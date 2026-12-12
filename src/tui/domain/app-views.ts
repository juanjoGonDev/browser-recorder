import type {
  BrowserChoice,
  BrowserId,
} from '../../shared/domain/browser-choice.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import type {
  DialogType,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';

/** A recording opened in the editor and where its Save writes it back. */
export interface EditableRecording {
  /** The Library folder, which the recording's own slug may not match. */
  readonly folder: string;
  /** The file as opened; Save refuses once the file differs from it. */
  readonly revision: string;
  readonly recording: Recording;
}

/** The TUI's own view of a library entry; composition adapts the real one. */
export type LibraryEntryView =
  | {
      readonly kind: 'valid';
      readonly slug: string;
      readonly name: string;
      readonly createdAt: string;
      readonly durationMs: number;
      readonly stepCount: number;
      /** What the recording ran on; absent when the source cannot tell. */
      readonly browser?: BrowserChoice;
      /** The assigned certificate, joined with its vault status. */
      readonly certificate?: LibraryCertificateView;
    }
  | {
      readonly kind: 'invalid';
      readonly slug: string;
      readonly reason: string;
    };

export type CertificateStatusView = 'valid' | 'expiring-soon' | 'expired';

/** A stored certificate as the Certificates screen lists it: no secret. */
export interface CertificateView {
  readonly id: string;
  readonly label: string;
  readonly commonName: string;
  /** ISO 8601 end of validity. */
  readonly validTo: string;
  readonly status: CertificateStatusView;
  readonly daysLeft: number;
}

/** What import step 2 shows read-only before the label is confirmed. */
export interface CertificatePreviewView {
  readonly commonName: string;
  readonly validTo: string;
  readonly status: CertificateStatusView;
  readonly daysLeft: number;
}

/** The result of import step 1: an opaque token, never the secret itself. */
export interface PendingImportView {
  readonly token: string;
  readonly suggestedLabel: string;
  readonly preview: CertificatePreviewView;
}

/** `missing`: not in the vault; `unknown`: the vault could not be read. */
export interface LibraryCertificateView {
  readonly id: string;
  readonly origins: readonly string[];
  readonly label: string | null;
  readonly status: CertificateStatusView | 'missing' | 'unknown';
  readonly daysLeft: number | null;
}

export type EnvironmentView =
  | {
      readonly kind: 'ready';
      readonly linuxHint: string | null;
      /** Labels of the browsers found on this machine. */
      readonly browsers: readonly string[];
    }
  | {
      readonly kind: 'failed';
      readonly manualCommand: string;
      readonly exitCode: number | null;
    };

export interface DialogView {
  readonly dialogType: DialogType;
  readonly message: string;
  readonly defaultValue: string;
}

export interface RecordingUpdateView {
  readonly events: readonly RecordingEvent[];
  readonly pendingDialog: DialogView | null;
  readonly isClosed: boolean;
  readonly isPaused: boolean;
  readonly hasCrashedPage: boolean;
  /** Replaces launch warnings after a recording restart. */
  readonly warnings?: readonly string[];
  /** What the save stored; non-empty only on the closing update. */
  readonly certificateRequests: readonly string[];
}

/** What a finished save left behind, for the TUI to explain. */
export interface SavedRecordingView {
  /** The https origins that asked for a client certificate and were stored. */
  readonly certificateRequests: readonly string[];
}

/** One way to provide the profile of a browser, as the picker lists it. */
export interface ProfileOptionView {
  readonly choice: BrowserChoice;
  readonly label: string;
  /** A caution to show next to the option, if any. */
  readonly note: string | null;
}

export interface BrowserOptionView {
  readonly browserId: BrowserId;
  readonly label: string;
  readonly profiles: readonly ProfileOptionView[];
}

export interface LiveRecordingView {
  /** Cautions raised while preparing the browser (for example a stale copy). */
  readonly warnings: readonly string[];
  subscribe(listener: (update: RecordingUpdateView) => void): () => void;
  respondToDialog(response: {
    readonly action: 'accept' | 'dismiss';
    readonly promptText: string | null;
  }): Promise<void>;
  /** Saves and ends the session. */
  stop(): Promise<SavedRecordingView>;
  discard(): Promise<void>;
  /** Starts over with the same setup; rejects with the failure message. */
  restart(): Promise<void>;
  pause(): void;
  resume(): Promise<void>;
}

export interface ReplayStepView {
  readonly index: number;
  /** `skipped`: in a branch a condition did not take. */
  readonly status: 'pending' | 'running' | 'done' | 'skipped';
  readonly driftMs: number | null;
  /** The iteration a repeat is in, `null` for any other step. */
  readonly iteration?: number | null;
  /** The candidate a pick-first chose, counted from one. */
  readonly pick?: {
    readonly position: number;
    readonly scanned: number;
  } | null;
}

export interface ReplayView {
  readonly status: 'running' | 'succeeded' | 'failed' | 'cancelled';
  readonly steps: readonly ReplayStepView[];
  readonly errorMessage: string | null;
  /** The step that found nothing and why; `null` for every other ending. */
  readonly notFound?: {
    readonly step: number;
    readonly reason: 'none-found' | 'exhausted';
  } | null;
  /** Non-fatal notes the script printed, such as a network settle cap. */
  readonly warnings: readonly string[];
  /** The folder holding this run's log and evidence; `null` without one. */
  readonly runDirectory: string | null;
  /** The dialog the script waits for an answer to; `null` when none waits. */
  readonly pendingDialog?: DialogView | null;
}

export interface LiveReplayView {
  readonly warnings: readonly string[];
  subscribe(listener: (view: ReplayView) => void): () => void;
  cancel(): Promise<void>;
  answerDialog(response: {
    readonly action: 'accept' | 'dismiss';
    readonly promptText: string | null;
  }): void;
  readonly finished: Promise<ReplayView>;
}

export type McpPermissionView = 'read' | 'replay' | 'edit';

/** An MCP client as the owner decides on it; its name is plain text. */
export interface McpClientView {
  readonly key: string;
  readonly name: string;
  readonly status: 'pending' | 'allowed' | 'revoked';
  readonly grants: Readonly<Record<McpPermissionView, boolean>>;
  readonly lastSeenAt: string;
}

/** One tool call, with no argument: only a fixed-vocabulary summary. */
export interface McpActivityView {
  readonly at: string;
  readonly client: string;
  readonly tool: string;
  readonly outcome: 'ok' | 'denied' | 'error';
  readonly summary: string | null;
}

/** One entry of the history of changes made to recordings. */
export interface ChangeView {
  readonly slug: string;
  /** The history file, which names the version a restore puts back. */
  readonly file: string;
  readonly at: string;
  readonly client: string;
  readonly tool: 'update' | 'undo' | 'restore';
  readonly changed: number;
  readonly note: string;
  readonly diff: readonly string[];
}

export interface McpView {
  readonly clients: readonly McpClientView[];
  /** Oldest first. */
  readonly activity: readonly McpActivityView[];
  /** Commands built from this installation's Node and entry paths. */
  readonly connect: { readonly claudeCode: string; readonly json: string };
}
