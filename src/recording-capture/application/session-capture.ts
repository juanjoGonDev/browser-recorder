import type {
  DialogAnswer,
  DialogInput,
} from '../domain/to-recording-event.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { addCertificateRequest } from '../domain/certificate-requests.ts';
import type { PageSignal, SessionSignal } from './ports/browser-launcher.ts';
import {
  applyDialogAnswer,
  applySignal,
  createTimeline,
} from './session-timeline.ts';
import type { Timeline } from './session-timeline.ts';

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
        return 'notice';
      case 'dialog-closed':
        this.dialog = null;
        return this.record(signal);
      case 'dom':
      case 'navigation':
      case 'page-opened':
      case 'page-closed':
        return this.record(signal);
    }
  }

  /** The browser already got the answer; this clears the prompt and records it. */
  answerDialog(answer: DialogAnswer, nowMs: number): CaptureChange {
    const dialog: DialogInput | null = this.dialog;
    if (dialog === null) return 'none';
    this.dialog = null;
    this.timeline = applyDialogAnswer(this.timeline, { dialog, answer, nowMs });
    return 'timeline';
  }

  elapsedMs(nowMs: number): number {
    return Math.round(nowMs - this.timeline.t0);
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

  private record(signal: PageSignal): CaptureChange {
    this.timeline = applySignal(this.timeline, signal);
    return this.timeline.hasEnded ? 'ended' : 'timeline';
  }
}
