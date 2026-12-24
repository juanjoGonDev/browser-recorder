import type { ReplayTiming } from '../../shared/domain/replay-timing.ts';
import type { BrowserChoice } from '../../shared/domain/browser-choice.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import type {
  DialogType,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { BrowserPicker, PickerField } from './browser-picker.ts';
import type { ConditionForm } from './condition-form.ts';
import type { StepDraft } from './edit-steps.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
import type { ValuesForm } from './values-form-types.ts';
import type {
  CertificatePreviewView,
  CertificateView,
  ChangeView,
  DialogView,
  EditableRecording,
  LibraryEntryView,
  McpView,
  ReplayView,
} from './app-views.ts';

/** A single-line editable field. `cursor` is an index into `value`. */
export interface TextField {
  readonly value: string;
  readonly cursor: number;
}

/** A selection inside a scrollable list, kept visible by `list-window`. */
export interface ListCursor {
  readonly selected: number;
  readonly top: number;
}

export interface SetupScreen {
  readonly kind: 'setup';
  readonly phase: 'checking' | 'installing' | 'failed';
  readonly lines: readonly string[];
  readonly manualCommand: string | null;
  /** The installer's exit code after a failed install, when it had one. */
  readonly exitCode: number | null;
  /** Labels of the other browsers found, which can still record. */
  readonly browsers: readonly string[];
}

export interface MainMenuScreen {
  readonly kind: 'main-menu';
  readonly selected: number;
}

/**
 * "No certificate" plus the stored certificates as one cycle field, and the
 * origins the choice applies to. Shared by the library action and the form.
 */
export interface CertificatePicker {
  readonly certificates: readonly CertificateView[];
  /** 0 is "No certificate"; `n` is `certificates[n - 1]`. */
  readonly certificateIndex: number;
  readonly origins: TextField;
}

/** Every field of the new-recording form that can hold the cursor. */
export type FormFocus =
  'name' | 'url' | PickerField | 'certificate' | 'origins';

export interface NewRecordingScreen extends BrowserPicker, CertificatePicker {
  readonly kind: 'new-recording';
  readonly name: TextField;
  readonly startUrl: TextField;
  readonly focus: FormFocus;
  readonly error: string | null;
}

export interface RecordingScreen {
  readonly kind: 'recording';
  readonly name: string;
  readonly browser: BrowserChoice;
  /** Cautions raised while preparing the browser, shown for the whole run. */
  readonly warnings: readonly string[];
  readonly startedAtMs: number;
  readonly events: readonly RecordingEvent[];
  readonly pendingDialog: DialogView | null;
  /** Text typed for a pending `prompt` dialog. */
  readonly promptText: TextField;
  readonly isConfirmingDiscard: boolean;
  readonly isStopping: boolean;
  /** When the pause began, in `nowMs` ticks; `null` while recording. */
  readonly pausedAtMs: number | null;
  readonly isConfirmingRestart: boolean;
  readonly isRestarting: boolean;
  /** The failure of the last restart; `null` when none is pending. */
  readonly restartError: string | null;
  readonly hasCrashedPage: boolean;
}

export type LibraryMode =
  | { readonly kind: 'browse' }
  | { readonly kind: 'rename'; readonly field: TextField }
  | { readonly kind: 'confirm-delete' }
  | ChangeBrowserMode
  | AssignCertificateMode;

/**
 * Picks another browser for one recording. The slug is captured when the mode
 * opens, so a refresh of the list can never retarget the save.
 */
export interface ChangeBrowserMode extends BrowserPicker {
  readonly kind: 'change-browser';
  readonly slug: string;
  readonly current: BrowserChoice;
  readonly focus: PickerField;
}

/**
 * Picks the certificate of one recording and the origins it is offered to.
 * The slug is captured when the mode opens, like the browser change.
 */
export interface AssignCertificateMode extends CertificatePicker {
  readonly kind: 'assign-certificate';
  readonly slug: string;
  /** Whether the recording had an assignment, so "none" has work to do. */
  readonly hasAssignment: boolean;
  readonly focus: 'certificate' | 'origins';
  /** Set when the recording's assigned certificate is gone from the vault. */
  readonly notice: string | null;
}

export interface LibraryScreen {
  readonly kind: 'library';
  readonly entries: readonly LibraryEntryView[];
  readonly cursor: ListCursor;
  readonly mode: LibraryMode;
  readonly error: string | null;
  /** A dismissible heads-up that is not an error; a key clears it once drawn. */
  readonly certificateNotice: string | null;
  /** True once a frame has drawn the notice; only then can a key close it. */
  readonly isNoticeDrawn?: boolean;
  /** True while the last listing failed, so an empty list proves nothing. */
  readonly isListingFailed?: boolean;
  /**
   * True until the first listing of this screen arrives or fails: an empty
   * list then means "not read yet", not an empty library.
   */
  readonly isLoading?: boolean;
  /** How the next replay is paced; always recorded when the screen opens. */
  readonly timing: ReplayTiming;
}

/** Import step 1: where the file is and its password (never rendered). */
export interface ImportSourceMode {
  readonly kind: 'import-source';
  readonly path: TextField;
  readonly password: TextField;
  readonly focus: 'path' | 'password';
}

/** Import step 2: the inspected file is held by token, never by password. */
export interface ImportLabelMode {
  readonly kind: 'import-label';
  readonly token: string;
  readonly label: TextField;
  readonly preview: CertificatePreviewView;
}

export type CertificatesMode =
  | { readonly kind: 'browse' }
  | ImportSourceMode
  | ImportLabelMode
  | {
      readonly kind: 'rename';
      readonly id: string;
      readonly field: TextField;
    }
  | {
      readonly kind: 'confirm-delete';
      readonly id: string;
      readonly label: string;
      /** How many recordings use the certificate. */
      readonly assignedCount: number;
    };

export interface CertificatesScreen {
  readonly kind: 'certificates';
  readonly entries: readonly CertificateView[];
  readonly cursor: ListCursor;
  readonly mode: CertificatesMode;
  readonly error: string | null;
}

export type McpMode = 'browse' | 'confirm-forget' | 'confirm-edit' | 'connect';

export interface McpScreen {
  readonly kind: 'mcp';
  readonly view: McpView;
  /** Index into `view.clients`. */
  readonly selected: number;
  readonly mode: McpMode;
  readonly error: string | null;
  /** True until the first load arrives: no client yet means "not read". */
  readonly isLoading: boolean;
}

export type ChangesMode = 'list' | 'detail' | 'confirm-restore';

/** The changes MCP clients and the owner made to recordings, newest first. */
export interface ChangesScreen {
  readonly kind: 'changes';
  readonly entries: readonly ChangeView[];
  readonly selected: number;
  readonly mode: ChangesMode;
  readonly error: string | null;
  readonly notice: string | null;
  readonly isLoading: boolean;
}

export interface TimelineScreen {
  readonly kind: 'timeline';
  readonly recording: Recording;
  readonly cursor: ListCursor;
}

/** What an edit field changes on the selected step. */
export type EditorField = 'text' | 'url' | 'pause';

export type EditorMode =
  | { readonly kind: 'browse' }
  /** `hasMoved` once the grabbed step moved, so the whole move is one undo. */
  | { readonly kind: 'move'; readonly hasMoved: boolean }
  | {
      readonly kind: 'edit';
      readonly field: EditorField;
      readonly input: TextField;
    }
  | { readonly kind: 'insert-step'; readonly input: TextField }
  | { readonly kind: 'confirm-discard' }
  /** The condition of the selected `if`, open in its form. */
  | { readonly kind: 'condition'; readonly form: ConditionForm }
  /** Deleting an `if` takes `count` steps with it, so it asks first. */
  | { readonly kind: 'confirm-delete'; readonly count: number }
  /** The recording's inputs, listed; `cursor` is the selected one. */
  | { readonly kind: 'inputs'; readonly cursor: number }
  /** One input open in its form; `index` is `null` while it is being added. */
  | {
      readonly kind: 'input-form';
      readonly form: ValuesForm;
      readonly index: number | null;
    }
  /** The value of the selected fill or goto, open in its form. */
  | { readonly kind: 'bind-form'; readonly form: ValuesForm }
  /** The selected pick-first, open in its form. */
  | { readonly kind: 'pick-form'; readonly form: ValuesForm }
  /** A new assert or extract, or the selected one, open in its form. */
  | {
      readonly kind: 'result-form';
      readonly form: ValuesForm;
      readonly isNew: boolean;
    }
  | {
      readonly kind: 'dialog-answer';
      readonly index: number;
      readonly dialogType: DialogType;
      readonly input: TextField;
    };

/**
 * Edits a draft of one recording's steps. Nothing is written until Save; the
 * selected step is the one every edit acts on.
 */
export interface EditorScreen {
  readonly kind: 'editor';
  /** As opened or last saved: Save refuses when the file no longer matches. */
  readonly opened: EditableRecording;
  readonly draft: StepDraft;
  /** Earlier drafts, newest last; undo restores the last one. */
  readonly history: readonly StepDraft[];
  readonly cursor: ListCursor;
  readonly mode: EditorMode;
  readonly error: string | null;
  readonly notice: string | null;
}

/** Asks for the inputs of a recording before it replays. */
export interface RunInputsScreen {
  readonly kind: 'run-inputs';
  readonly name: string;
  readonly slug: string;
  readonly timing: ReplayTiming;
  /** The day relative dates are read on: the one the replay will use. */
  readonly today: string;
  readonly inputs: readonly InputDeclaration[];
  /** The typed text of every input, by name. */
  readonly form: ValuesForm;
  readonly error: string | null;
}

export interface ReplayScreen {
  readonly kind: 'replay';
  readonly name: string;
  readonly browser: BrowserChoice;
  /** For example the fallback to the bundled browser. */
  readonly warnings: readonly string[];
  readonly events: readonly RecordingEvent[];
  readonly view: ReplayView;
  /** The pacing this replay runs with. */
  readonly timing: ReplayTiming;
  readonly startedAtMs: number;
  readonly promptText?: TextField;
}

export type Screen =
  | SetupScreen
  | MainMenuScreen
  | NewRecordingScreen
  | RecordingScreen
  | LibraryScreen
  | CertificatesScreen
  | McpScreen
  | ChangesScreen
  | TimelineScreen
  | EditorScreen
  | RunInputsScreen
  | ReplayScreen;

export interface AppState {
  readonly screen: Screen;
  /** Last tick of the injected timers, so renderers stay pure. */
  readonly nowMs: number;
  /** Rows a scrollable list may use; follows the terminal size. */
  readonly listRows: number;
  /** A notice no frame drew before the Library was left; the next Library shows it. */
  readonly pendingCertificateNotice?: string | null;
  /**
   * What was typed in each recording's run-inputs prompt, by slug. Kept for
   * the process only: never written anywhere, a sensitive input never in it.
   */
  readonly sessionInputs?: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
  /** Shown on the setup screen and the main menu when relevant. */
  readonly linuxHint: string | null;
  /**
   * False after a failed install with no other browser found: only the
   * library stays usable.
   */
  readonly isBrowserAvailable: boolean;
  /** True after a failed install: the bundled browser is not offered. */
  readonly isBundledMissing: boolean;
  /** Labels of the browsers found on this machine, for the main menu. */
  readonly detectedBrowsers: readonly string[];
  readonly isQuitting: boolean;
}
