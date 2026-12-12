import type {
  DialogAnswer,
  DialogInput,
} from '../domain/to-recording-event.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { addCertificateRequest } from '../domain/certificate-requests.ts';
import type { PageSignal, SessionSignal } from './ports/browser-launcher.ts';
import { applyDialogAnswer, createTimeline } from './session-timeline.ts';
import type { Timeline } from './session-timeline.ts';
import {
  applyGatedSignal,
  elapsedMs,
  pauseTimeline,
  rememberPausedNavigationTrigger,
  resumeTimeline,
} from './timeline-pause.ts';
import { wasReceivedWhilePaused } from './session-timeline-state.ts';

/**
 * What a signal changed, so the run knows what to do next: `requests` saves,
 * `notice` publishes, `timeline` saves and publishes, `ended` wraps up.
 */
export type CaptureChange =
  'none' | 'requests' | 'notice' | 'timeline' | 'ended';

type DialogSignal = Extract<PageSignal, { kind: 'dialog-opened' }>;

export interface SessionCaptureOptions {
  readonly t0: number;
  /** Origins the certificate handoff already covers; never collected. */
  readonly handedOverOrigins: readonly string[];
}

/** Everything one browser session captured; a restart replaces it whole. */
export class SessionCapture {
  private timeline: Timeline;
  private dialog: DialogSignal | null = null;
  private shouldOmitDialogAnswer = false;
  private requests: readonly string[] = [];
  private isCrashNoticeRaised = false;
  private readonly handedOverOrigins: readonly string[];

  constructor(options: SessionCaptureOptions) {
    this.timeline = createTimeline(options.t0);
    this.handedOverOrigins = options.handedOverOrigins;
  }

  get events(): readonly RecordingEvent[] {
    return this.timeline.events;
  }

  get pendingDialog(): DialogSignal | null {
    return this.dialog;
  }

  get isPaused(): boolean {
    return this.timeline.pause !== null;
  }

  /** A page crashed; the notice stays until the capture is replaced. */
  get hasCrashedPage(): boolean {
    return this.isCrashNoticeRaised;
  }

  get certificateRequests(): readonly string[] {
    return this.requests;
  }

  apply(signal: SessionSignal): CaptureChange {
    switch (signal.kind) {
      case 'certificate-requested':
        return this.collectRequest(signal.origin);
      case 'page-crashed':
        this.isCrashNoticeRaised = true;
        return 'notice';
      case 'browser-closed':
        return 'ended';
      case 'dialog-opened':
        this.dialog = signal;
        this.shouldOmitDialogAnswer = this.wasOpenedAfterPausedAction(signal);
        return 'notice';
      case 'dialog-closed':
        return this.closeDialog(signal);
      case 'dom':
      case 'navigation':
      case 'page-opened':
      case 'page-closed':
        return this.record(signal);
    }
  }

  /**
   * The browser already got the answer; this clears the prompt and, unless
   * paused, records it. Paused answers are lost, not deferred.
   */
  answerDialog(answer: DialogAnswer, nowMs: number): CaptureChange {
    const dialog: DialogInput | null = this.dialog;
    if (dialog === null) return 'none';
    this.dialog = null;
    const shouldOmitAnswer = this.shouldOmitDialogAnswer;
    this.shouldOmitDialogAnswer = false;
    if (this.isPaused) {
      this.timeline = rememberPausedNavigationTrigger(
        this.timeline,
        dialog.pageId,
      );
      return 'notice';
    }
    if (shouldOmitAnswer) return 'notice';
    this.timeline = applyDialogAnswer(this.timeline, { dialog, answer, nowMs });
    return 'timeline';
  }

  pause(nowMs: number): CaptureChange {
    const next = pauseTimeline(this.timeline, nowMs);
    return this.replace(next, 'notice');
  }

  resume(nowMs: number): CaptureChange {
    const next = resumeTimeline(this.timeline, nowMs);
    return this.replace(next, 'timeline');
  }

  elapsedMs(nowMs: number): number {
    return elapsedMs(this.timeline, nowMs);
  }

  durationMs(nowMs: number): number {
    return Math.max(this.timeline.lastOffsetMs, this.elapsedMs(nowMs));
  }

  /** Outside the timeline: a site asking for a certificate is not a user step. */
  private collectRequest(origin: string): CaptureChange {
    const next = addCertificateRequest(
      this.requests,
      origin,
      this.handedOverOrigins,
    );
    if (next === this.requests) return 'none';
    this.requests = next;
    return 'requests';
  }

  /** A paused browser answer records nothing, but the prompt is gone. */
  private afterDialogClosed(change: CaptureChange): CaptureChange {
    return change === 'none' ? 'notice' : change;
  }

  private wasOpenedAfterPausedAction(dialog: DialogSignal): boolean {
    const { pause, pendingPausedNavigationTriggers } = this.timeline;
    const hasPausedTrigger =
      pause === null
        ? pendingPausedNavigationTriggers.has(dialog.pageId)
        : pause.triggeredPageIds.has(dialog.pageId);
    if (!hasPausedTrigger) return false;
    if (wasReceivedWhilePaused(this.timeline, dialog.receivedAt)) return true;
    const lastActionAtMs =
      this.timeline.navigation.get(dialog.pageId)?.lastActionAtMs ?? null;
    return !(
      this.timeline.resumedAtMs !== null &&
      lastActionAtMs !== null &&
      lastActionAtMs >= this.timeline.resumedAtMs &&
      lastActionAtMs <= dialog.receivedAt
    );
  }

  private closeDialog(
    signal: Extract<PageSignal, { kind: 'dialog-closed' }>,
  ): CaptureChange {
    this.dialog = null;
    const shouldOmitAnswer = this.shouldOmitDialogAnswer;
    this.shouldOmitDialogAnswer = false;
    if (
      shouldOmitAnswer &&
      !wasReceivedWhilePaused(this.timeline, signal.receivedAt)
    ) {
      return 'notice';
    }
    return this.afterDialogClosed(this.record(signal));
  }

  private replace(next: Timeline, change: CaptureChange): CaptureChange {
    if (next === this.timeline) return 'none';
    this.timeline = next;
    return change;
  }

  private record(signal: PageSignal): CaptureChange {
    const wasReceivedDuringPause =
      (signal.kind === 'dom' || signal.kind === 'dialog-closed') &&
      wasReceivedWhilePaused(this.timeline, signal.receivedAt);
    const next = applyGatedSignal(this.timeline, signal);
    const didChange = next !== this.timeline;
    const didRecordEvent = next.events !== this.timeline.events;
    this.timeline = next;
    if (next.hasEnded) return 'ended';
    if (!didChange) return 'none';
    if (wasReceivedDuringPause) return 'none';
    if (didRecordEvent) return 'timeline';
    return next.pause === null ? 'timeline' : 'none';
  }
}
