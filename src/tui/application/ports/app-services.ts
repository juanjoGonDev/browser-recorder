import type { Recording } from '../../../shared/domain/recording.ts';
import type { BrowserChoice } from '../../../shared/domain/browser-choice.ts';
import type { CertificateAssignment } from '../../../shared/domain/certificate-assignment.ts';
import type { ResolvedInputs } from '../../../shared/domain/recording-inputs.ts';
import type { ReplayTiming } from '../../../shared/domain/replay-timing.ts';
import type {
  BrowserOptionView,
  CertificateView,
  ChangeView,
  EditableRecording,
  EnvironmentView,
  LibraryEntryView,
  LiveRecordingView,
  LiveReplayView,
  McpPermissionView,
  McpView,
  PendingImportView,
} from '../../domain/app-views.ts';

export interface NewRecordingRequest {
  readonly name: string;
  readonly startUrl: string | null;
}

/**
 * Everything the TUI may ask of the application. Implemented only in
 * `src/composition/create-app-services.ts`; tests use fakes. Methods reject
 * with an `Error` whose message is safe to show inline (for example a rename
 * conflict).
 */
/** The part of a recording the editor changes. */
export type RecordingSteps = Pick<
  Recording,
  'events' | 'durationMs' | 'inputs'
>;

export interface AppServices {
  readonly environment: {
    /** Checks Chromium, installing it when missing; streams installer lines. */
    ensureBrowser(onLine: (line: string) => void): Promise<EnvironmentView>;
  };
  readonly library: {
    list(): Promise<readonly LibraryEntryView[]>;
    load(slug: string): Promise<Recording>;
    /** Loads the recording in the Library folder `slug` for the editor. */
    openForEdit(slug: string): Promise<EditableRecording>;
    /**
     * Writes edited steps to the folder `opened` came from and regenerates
     * the script. Refuses when the file no longer matches `opened`.
     */
    saveSteps(
      opened: EditableRecording,
      steps: RecordingSteps,
    ): Promise<EditableRecording>;
    /**
     * Why the loader would refuse this recording, or `null` when it loads:
     * the editor accepts exactly what loading accepts.
     */
    check(recording: Recording): string | null;
    /** An error message, or `null` when the name is acceptable. */
    validateName(name: string): string | null;
    /** An error message, or `null` when the URL is empty or http/https. */
    validateStartUrl(startUrl: string): string | null;
    rename(slug: string, name: string): Promise<void>;
    /** Sets the browser, profile mode and profile of a saved recording. */
    changeBrowser(slug: string, choice: BrowserChoice): Promise<void>;
    remove(slug: string): Promise<void>;
    /** Assigns a certificate and origins, or unassigns with `null`. */
    assignCertificate(
      slug: string,
      assignment: CertificateAssignment | null,
    ): Promise<void>;
    /** The origins derived from a saved recording's events. */
    suggestedOrigins(slug: string): Promise<readonly string[]>;
  };
  readonly certificates: {
    list(): Promise<readonly CertificateView[]>;
    /** Import step 1: reads and inspects the file; the password is not kept by the caller. */
    inspectImport(request: {
      readonly path: string;
      readonly password: string;
    }): Promise<PendingImportView>;
    /** Import step 2: stores exactly what step 1 inspected under `label`. */
    commitImport(token: string, label: string): Promise<CertificateView>;
    discardImport(token: string): void;
    rename(id: string, label: string): Promise<CertificateView>;
    remove(id: string): Promise<void>;
    /** How many valid recordings use the certificate. */
    countAssigned(id: string): Promise<number>;
    /** An error message, or `null` when the label is acceptable. */
    validateLabel(label: string): string | null;
  };
  readonly browsers: {
    /** The detected browsers, each with the profiles it can offer. */
    list(): Promise<readonly BrowserOptionView[]>;
  };
  readonly recording: {
    start(
      request: NewRecordingRequest & {
        readonly browser: BrowserChoice;
        readonly certificate?: CertificateAssignment | null;
      },
    ): Promise<LiveRecordingView>;
  };
  readonly replay: {
    /** `inputs` are the values the prompt resolved; the defaults when absent. */
    start(
      slug: string,
      timing: ReplayTiming,
      inputs?: ResolvedInputs,
    ): Promise<LiveReplayView>;
    /** One result of a draft, run headless in a throwaway copy, redacted. */
    preview(
      recording: Recording,
      stepIndex: number,
      signal: AbortSignal,
    ): Promise<string>;
    /** The day a replay reads relative dates on, as `yyyy-MM-dd`. */
    today(): string;
  };
  /** The MCP clients and their grants; every change applies to the next call. */
  readonly mcp: {
    load(): Promise<McpView>;
    /** Flips one grant and allows the client. */
    toggleGrant(key: string, permission: McpPermissionView): Promise<void>;
    revoke(key: string): Promise<void>;
    forget(key: string): Promise<void>;
    /** The changes made to recordings, newest first. */
    changes(): Promise<readonly ChangeView[]>;
    /** Puts back the version before the change `file` names, in `slug`. */
    restore(slug: string, file: string): Promise<void>;
  };
}
