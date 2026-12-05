import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import type { BrowserChoice } from '../../shared/domain/browser-choice.ts';
import type { ClientCertificateHandoff } from '../../shared/domain/client-certificate.ts';
import type { Display, Recording } from '../../shared/domain/recording.ts';
import type {
  BrowserLauncher,
  BrowserSession,
  LaunchTarget,
  PageSignal,
  SessionSignal,
} from './ports/browser-launcher.ts';
import type { LaunchTargetRenewer } from './ports/launch-target-renewer.ts';
import type { MonotonicClock } from './ports/monotonic-clock.ts';
import type { RecordingSink } from './ports/recording-sink.ts';
import { createSaveQueue } from './save-queue.ts';
import type { SaveQueue } from './save-queue.ts';
import { SessionCapture } from './session-capture.ts';
import type { CaptureChange } from './session-capture.ts';

/** New recordings use a real window of this size, not emulated metrics. */
const DEFAULT_DISPLAY: Display = { kind: 'window', width: 1280, height: 800 };
/** Writes wait this long for a quiet moment so a typing burst saves once. */
const SAVE_DEBOUNCE_MS = 250;

export interface RecordingUpdate {
  readonly events: readonly RecordingEvent[];
  readonly pendingDialog: PageSignal | null;
  readonly isClosed: boolean;
  readonly isPaused: boolean;
  readonly hasCrashedPage: boolean;
}

export interface LiveRecording {
  subscribe(listener: (update: RecordingUpdate) => void): () => void;
  respondToDialog: BrowserSession['respondToDialog'];
  stop(): Promise<Recording>;
  discard(): Promise<void>;
  restart(): Promise<void>;
  pause(): void;
  resume(): void;
}

export interface StartRecordingDeps {
  readonly launcher: BrowserLauncher;
  readonly clock: MonotonicClock;
  readonly sink: RecordingSink;
  /** Plans a fresh launch target for each restart. */
  readonly renewer: LaunchTargetRenewer;
  readonly now: () => Date;
  /** Opens no window; the composition sets it for tests and automation. */
  readonly isHeadless?: boolean;
}

export interface StartRecordingRequest {
  readonly name: string;
  readonly slug: string;
  readonly startUrl: string | null;
  /** Stored in the recording; replay launches the same browser and mode. */
  readonly browser: BrowserChoice;
  /** What the composition prepared for that choice. */
  readonly target: LaunchTarget;
  /** Offered to the listed origins only; absent keeps today's launch. */
  readonly clientCertificate?: ClientCertificateHandoff;
}

type Listener = (update: RecordingUpdate) => void;

/** One live session: owns the timeline, the debounced saves and the end. */
class RecordingRun implements LiveRecording {
  private capture: SessionCapture;
  private isClosed = false;
  private readonly listeners = new Set<Listener>();
  private readonly saves: SaveQueue;
  private outcome: Promise<Recording | null> | null = null;
  private readonly createdAt: string;
  private readonly deps: StartRecordingDeps;
  private readonly request: StartRecordingRequest;
  private readonly browser: BrowserSession;

  constructor(
    deps: StartRecordingDeps,
    request: StartRecordingRequest,
    browser: BrowserSession,
  ) {
    this.deps = deps;
    this.request = request;
    this.browser = browser;
    this.saves = createSaveQueue(deps.sink, SAVE_DEBOUNCE_MS);
    this.capture = this.freshCapture();
    this.createdAt = deps.now().toISOString();
    browser.onSignal((signal) => {
      this.handle(signal);
    });
  }

  respondToDialog: BrowserSession['respondToDialog'] = async (response) => {
    await this.browser.respondToDialog(response);
    if (this.outcome !== null) return;
    this.react(this.capture.answerDialog(response, this.deps.clock.now()));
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

  // Replaced by the real behavior in the restart work package.
  restart(): Promise<void> {
    return Promise.reject(new Error('not implemented'));
  }

  pause(): void {
    if (this.outcome !== null) return;
    this.react(this.capture.pause(this.deps.clock.now()));
  }

  resume(): void {
    if (this.outcome !== null) return;
    this.react(this.capture.resume(this.deps.clock.now()));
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

  private async finish(): Promise<Recording> {
    this.saves.cancel();
    try {
      await this.saves.idle();
      const recording = this.snapshot('complete');
      await this.saves.saveNow(recording);
      return recording;
    } finally {
      await this.closeBrowser();
      this.markClosed();
    }
  }

  private async abandon(): Promise<null> {
    this.saves.cancel();
    await this.saves.idle();
    await this.closeBrowser();
    this.markClosed();
    return null;
  }

  private markClosed(): void {
    this.isClosed = true;
    this.publish();
  }

  private async closeBrowser(): Promise<void> {
    // The browser may already be gone; closing it again is not an error.
    await this.browser.close().catch(() => undefined);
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
      durationMs: this.capture.durationMs(this.deps.clock.now()),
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

  private publish(): void {
    const update: RecordingUpdate = {
      events: this.capture.events,
      pendingDialog: this.capture.pendingDialog,
      isClosed: this.isClosed,
      isPaused: this.capture.isPaused,
      hasCrashedPage: !this.isClosed && this.capture.hasCrashedPage,
    };
    for (const listener of this.listeners) listener(update);
  }
}

export async function startRecording(
  deps: StartRecordingDeps,
  request: StartRecordingRequest,
): Promise<LiveRecording> {
  const browser = await deps.launcher.launch({
    startUrl: request.startUrl,
    display: DEFAULT_DISPLAY,
    isHeadless: deps.isHeadless ?? false,
    target: request.target,
    ...(request.clientCertificate === undefined
      ? {}
      : { clientCertificate: request.clientCertificate }),
  });
  return new RecordingRun(deps, request, browser);
}
