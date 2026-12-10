import type { Recording } from '../../shared/domain/recording.ts';
import type {
  BrowserSession,
  SessionSignal,
} from './ports/browser-launcher.ts';
import {
  DEFAULT_DISPLAY,
  launchSession,
  restartFailure,
} from './recording-contracts.ts';
import type {
  LiveRecording,
  RecordingUpdate,
  StartRecordingDeps,
  StartRecordingRequest,
} from './recording-contracts.ts';
import { createSaveQueue } from './save-queue.ts';
import type { SaveQueue } from './save-queue.ts';
import { SessionCapture } from './session-capture.ts';
import type { CaptureChange } from './session-capture.ts';

export type {
  LiveRecording,
  RecordingUpdate,
  StartRecordingDeps,
  StartRecordingRequest,
} from './recording-contracts.ts';

/** Writes wait this long for a quiet moment so a typing burst saves once. */
const SAVE_DEBOUNCE_MS = 250;

type Listener = (update: RecordingUpdate) => void;

interface ResumeOperation {
  readonly browser: BrowserSession;
  readonly capture: SessionCapture;
  promise: Promise<void>;
}

/** One live session: owns the capture, the debounced saves, restarts and the end. */
class RecordingRun implements LiveRecording {
  private capture: SessionCapture;
  private isClosed = false;
  private readonly listeners = new Set<Listener>();
  private readonly saves: SaveQueue;
  private outcome: Promise<Recording | null> | null = null;
  private restarting: Promise<void> | null = null;
  private resuming: ResumeOperation | null = null;
  private readonly createdAt: string;
  private readonly deps: StartRecordingDeps;
  private request: StartRecordingRequest;
  /** `null` while a restart is under way or after one failed. */
  private browser: BrowserSession | null = null;
  /** A detached browser whose close failed; a retry or the end closes it. */
  private unclosed: BrowserSession | null = null;
  /**
   * The duration of a capture kept because its browser did not close; `null`
   * once the capture was reset, when no browser means a duration of 0.
   */
  private retainedDurationMs: number | null = null;

  constructor(
    deps: StartRecordingDeps,
    request: StartRecordingRequest,
    browser: BrowserSession,
  ) {
    this.deps = deps;
    this.request = request;
    this.saves = createSaveQueue(deps.sink, SAVE_DEBOUNCE_MS);
    this.capture = this.freshCapture();
    this.createdAt = deps.now().toISOString();
    this.attach(browser);
  }

  respondToDialog: BrowserSession['respondToDialog'] = async (response) => {
    const browser = this.browser;
    const capture = this.capture;
    const outcome = this.outcome;
    await browser?.respondToDialog(response);
    if (
      this.outcome !== outcome ||
      this.outcome !== null ||
      this.browser !== browser ||
      this.capture !== capture
    ) {
      return;
    }
    this.react(capture.answerDialog(response, this.deps.clock.now()));
  };

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async stop(): Promise<Recording> {
    this.outcome ??= this.finish();
    const recording = await this.outcome;
    if (recording === null) throw new Error('The recording was discarded');
    return recording;
  }

  async discard(): Promise<void> {
    this.outcome ??= this.abandon();
    await this.outcome.catch(() => undefined);
  }

  /**
   * Starts over with the same setup. A failure leaves the run without a
   * browser, so the caller can try again or discard. The capture is empty
   * unless the old browser would not close: that one keeps its events and
   * duration, and a stop saves them.
   */
  restart(): Promise<void> {
    if (this.outcome !== null) return Promise.resolve();
    this.restarting ??= this.relaunch().finally(() => {
      this.restarting = null;
    });
    return this.restarting;
  }

  pause(): void {
    if (this.outcome !== null || this.browser === null) return;
    this.react(this.capture.pause(this.deps.clock.now()));
  }

  resume(): Promise<void> {
    // A flush started for a running capture would resume the next pause.
    if (
      this.outcome !== null ||
      this.browser === null ||
      !this.capture.isPaused
    ) {
      return Promise.resolve();
    }
    const browser = this.browser;
    const capture = this.capture;
    const current = this.resuming;
    if (
      current !== null &&
      current.browser === browser &&
      current.capture === capture
    ) {
      return current.promise;
    }
    const operation: ResumeOperation = {
      browser,
      capture,
      promise: Promise.resolve(),
    };
    operation.promise = this.finishResume(browser, capture).finally(() => {
      if (this.resuming === operation) this.resuming = null;
    });
    this.resuming = operation;
    return operation.promise;
  }

  private async finishResume(
    browser: BrowserSession,
    capture: SessionCapture,
  ): Promise<void> {
    await browser.flushPendingSignals();
    if (
      this.outcome !== null ||
      this.browser !== browser ||
      this.capture !== capture
    ) {
      return;
    }
    this.react(capture.resume(this.deps.clock.now()));
  }

  private async relaunch(): Promise<void> {
    // Detached first: nothing the old browser says reaches the new capture.
    if (this.browser !== null) {
      this.retainedDurationMs = this.capture.durationMs(this.deps.clock.now());
    }
    this.unclosed = this.browser ?? this.unclosed;
    this.browser = null;
    this.saves.cancel();
    await this.saves.idle();
    try {
      // A browser still running would hold the profile the relaunch needs.
      await this.unclosed?.close();
      this.unclosed = null;
    } catch (error) {
      // The old capture stays, so a stop saves what it recorded.
      this.publish();
      throw restartFailure('The previous browser could not be closed', error);
    }
    this.retainedDurationMs = null;
    this.capture = this.freshCapture();
    this.publish();
    const emptySnapshot = this.snapshot('recording');
    try {
      await this.saves.saveNow(emptySnapshot);
    } catch (error) {
      throw restartFailure(
        'The empty restart snapshot could not be saved',
        error,
      );
    }
    // A stop or discard requested meanwhile owns the cleanup: launch nothing.
    if (this.isEnding()) return;
    const renewed = await this.deps.renewer.renew();
    if (this.isEnding()) return;
    this.request = { ...this.request, target: renewed.target };
    this.publish(renewed.warnings);
    const session = await launchSession(this.deps, this.request);
    this.capture = this.freshCapture();
    this.attach(session);
    this.publish();
  }

  private attach(session: BrowserSession): void {
    this.browser = session;
    session.onSignal((signal) => {
      if (this.browser === session) this.handle(signal);
    });
  }

  private freshCapture(): SessionCapture {
    return new SessionCapture({
      t0: this.deps.clock.now(),
      handedOverOrigins: this.request.clientCertificate?.origins ?? [],
    });
  }

  private handle(signal: SessionSignal): void {
    if (this.outcome !== null) return;
    this.react(this.capture.apply(signal));
  }

  private react(change: CaptureChange): void {
    if (change === 'ended') {
      this.end();
      return;
    }
    if (change === 'requests' || change === 'timeline') this.scheduleSave();
    if (change === 'notice' || change === 'timeline') this.publish();
  }

  /** The browser is gone on its own: save what there is and wrap up. */
  private end(): void {
    this.outcome = this.finish();
    // A failed save is reported to whoever calls stop(); nobody awaits this one.
    this.outcome.catch(() => undefined);
  }

  private isEnding(): boolean {
    return this.outcome !== null;
  }

  private async finish(): Promise<Recording> {
    await this.restarting?.catch(() => undefined);
    this.saves.cancel();
    try {
      await this.saves.idle();
      const recording = this.snapshot('complete');
      await this.saves.saveNow(recording);
      return recording;
    } finally {
      await this.closeBrowser();
      await this.releaseLaunchTarget();
      this.markClosed();
    }
  }

  private async abandon(): Promise<null> {
    await this.restarting?.catch(() => undefined);
    this.saves.cancel();
    await this.saves.idle();
    await this.closeBrowser();
    await this.releaseLaunchTarget();
    this.markClosed();
    return null;
  }

  private markClosed(): void {
    this.isClosed = true;
    this.publish();
  }

  private async closeBrowser(): Promise<void> {
    // The browser may already be gone; closing it again is not an error.
    await this.browser?.close().catch(() => undefined);
    await this.unclosed?.close().catch(() => undefined);
  }

  private async releaseLaunchTarget(): Promise<void> {
    await this.deps.renewer.release().catch(() => undefined);
  }

  private snapshot(status: Recording['status']): Recording {
    return {
      schemaVersion: 2,
      name: this.request.name,
      slug: this.request.slug,
      startUrl: this.request.startUrl,
      createdAt: this.createdAt,
      updatedAt: this.deps.now().toISOString(),
      status,
      // Nothing is recording without a browser, however long the run waits.
      durationMs:
        this.browser === null
          ? (this.retainedDurationMs ?? 0)
          : this.capture.durationMs(this.deps.clock.now()),
      display: DEFAULT_DISPLAY,
      browser: this.request.browser,
      ...(this.capture.certificateRequests.length === 0
        ? {}
        : { certificateRequests: this.capture.certificateRequests }),
      events: this.capture.events,
    };
  }

  private scheduleSave(): void {
    this.saves.schedule(() => this.snapshot('recording'));
  }

  private publish(warnings?: readonly string[]): void {
    const update: RecordingUpdate = {
      events: this.capture.events,
      pendingDialog: this.capture.pendingDialog,
      isClosed: this.isClosed,
      isPaused: this.capture.isPaused,
      hasCrashedPage: !this.isClosed && this.capture.hasCrashedPage,
      ...(warnings === undefined ? {} : { warnings }),
    };
    for (const listener of this.listeners) listener(update);
  }
}

export async function startRecording(
  deps: StartRecordingDeps,
  request: StartRecordingRequest,
): Promise<LiveRecording> {
  const browser = await launchSession(deps, request);
  return new RecordingRun(deps, request, browser);
}
