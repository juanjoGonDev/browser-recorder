import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import type { BrowserChoice } from '../../shared/domain/browser-choice.ts';
import type { ClientCertificateHandoff } from '../../shared/domain/client-certificate.ts';
import type { Display, Recording } from '../../shared/domain/recording.ts';
import type {
  BrowserLauncher,
  BrowserSession,
  LaunchTarget,
  PageSignal,
} from './ports/browser-launcher.ts';
import type { LaunchTargetRenewer } from './ports/launch-target-renewer.ts';
import type { MonotonicClock } from './ports/monotonic-clock.ts';
import type { RecordingSink } from './ports/recording-sink.ts';

/** New recordings use a real window of this size, not emulated metrics. */
export const DEFAULT_DISPLAY: Display = {
  kind: 'window',
  width: 1280,
  height: 800,
};

export interface RecordingUpdate {
  readonly events: readonly RecordingEvent[];
  readonly pendingDialog: PageSignal | null;
  readonly isClosed: boolean;
  readonly isPaused: boolean;
  readonly hasCrashedPage: boolean;
  readonly warnings?: readonly string[];
}

export interface LiveRecording {
  subscribe(listener: (update: RecordingUpdate) => void): () => void;
  respondToDialog: BrowserSession['respondToDialog'];
  stop(): Promise<Recording>;
  discard(): Promise<void>;
  restart(): Promise<void>;
  pause(): void;
  resume(): Promise<void>;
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

export function launchSession(
  deps: StartRecordingDeps,
  request: StartRecordingRequest,
): Promise<BrowserSession> {
  return deps.launcher.launch({
    startUrl: request.startUrl,
    display: DEFAULT_DISPLAY,
    isHeadless: deps.isHeadless ?? false,
    target: request.target,
    ...(request.clientCertificate === undefined
      ? {}
      : { clientCertificate: request.clientCertificate }),
  });
}

export function restartFailure(step: string, error: unknown): Error {
  const detail = error instanceof Error ? error.message : String(error);
  return new Error(`${step}: ${detail}`, { cause: error });
}
