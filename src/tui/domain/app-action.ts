import type { BrowserChoice } from '../../shared/domain/browser-choice.ts';
import type { ReplayTiming } from '../../shared/domain/replay-timing.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import type {
  BrowserOptionView,
  CertificatePreviewView,
  CertificateView,
  ChangeView,
  EditableRecording,
  LibraryCertificateView,
  LibraryEntryView,
  McpView,
  RecordingUpdateView,
  ReplayView,
} from './app-views.ts';
import type { ChangesMode, McpMode } from './app-state.ts';
import type {
  BranchAction,
  ConditionAction,
  MenuTarget,
  PanelAction,
  TextEdit,
  WorkflowAction,
} from './intent.ts';

/** A change to the editor screen; see `reduce-editor`. */
export type EditorChange =
  | { readonly kind: 'begin-insert-step' }
  | { readonly kind: 'insert-step'; readonly event: RecordingEvent }
  | { readonly kind: 'insert-error'; readonly message: string }
  | { readonly kind: 'delete-step' }
  | { readonly kind: 'toggle-move' }
  | { readonly kind: 'move-step'; readonly delta: -1 | 1 }
  | { readonly kind: 'begin-edit'; readonly target: 'value' | 'pause' }
  | { readonly kind: 'apply-edit' }
  | { readonly kind: 'undo' }
  | { readonly kind: 'request-discard' }
  | { readonly kind: 'close-mode' }
  | { readonly kind: 'saved'; readonly opened: EditableRecording }
  | { readonly kind: 'failed'; readonly message: string }
  /** The file already holds `opened`; the draft stays unsaved. */
  | {
      readonly kind: 'partly-saved';
      readonly opened: EditableRecording;
      readonly message: string;
    }
  | { readonly kind: 'notice'; readonly message: string }
  | { readonly kind: 'branch-step'; readonly action: BranchAction }
  | { readonly kind: 'edit-condition'; readonly action: ConditionAction }
  | { readonly kind: 'confirm-delete'; readonly isYes: boolean }
  | { readonly kind: 'open-inputs' }
  | { readonly kind: 'panel'; readonly action: PanelAction }
  | { readonly kind: 'begin-bind' }
  | { readonly kind: 'begin-result' }
  | { readonly kind: 'ask-dialog'; readonly index: number }
  | { readonly kind: 'answer-dialog'; readonly action: 'accept' | 'dismiss' }
  | { readonly kind: 'workflow-step'; readonly action: WorkflowAction };

/** Every state change goes through one of these; the reducer is pure. */
export type AppAction =
  | { readonly type: 'tick'; readonly nowMs: number }
  | { readonly type: 'resize'; readonly listRows: number }
  | { readonly type: 'setup-output'; readonly line: string }
  | { readonly type: 'setup-installing' }
  | {
      readonly type: 'setup-ready';
      readonly linuxHint: string | null;
      readonly browsers: readonly string[];
    }
  | {
      readonly type: 'setup-failed';
      readonly manualCommand: string;
      readonly exitCode: number | null;
      /** Labels of the non-bundled browsers that can still record. */
      readonly browsers: readonly string[];
    }
  | { readonly type: 'navigate'; readonly target: MenuTarget }
  | { readonly type: 'move-selection'; readonly delta: number }
  | { readonly type: 'page-selection'; readonly direction: 'up' | 'down' }
  | { readonly type: 'switch-field' }
  | { readonly type: 'cycle-option'; readonly delta: number }
  | {
      readonly type: 'browsers-loaded';
      readonly browsers: readonly BrowserOptionView[];
    }
  | { readonly type: 'browsers-failed'; readonly message: string }
  | {
      readonly type: 'form-certificates-loaded';
      readonly certificates: readonly CertificateView[];
    }
  | { readonly type: 'edit-text'; readonly edit: TextEdit }
  | { readonly type: 'form-error'; readonly message: string | null }
  | {
      readonly type: 'recording-started';
      readonly name: string;
      readonly browser: BrowserChoice;
      readonly warnings: readonly string[];
    }
  | { readonly type: 'recording-updated'; readonly update: RecordingUpdateView }
  | { readonly type: 'recording-stopping' }
  | { readonly type: 'request-discard' }
  | { readonly type: 'cancel-discard' }
  | { readonly type: 'request-restart' }
  | { readonly type: 'cancel-restart' }
  | { readonly type: 'recording-restarting' }
  | { readonly type: 'recording-restarted' }
  | { readonly type: 'recording-restart-failed'; readonly message: string }
  | {
      readonly type: 'library-loaded';
      readonly entries: readonly LibraryEntryView[];
    }
  | { readonly type: 'begin-rename' }
  | { readonly type: 'begin-delete' }
  | { readonly type: 'begin-browser-change' }
  | {
      readonly type: 'certificate-assign-opened';
      readonly slug: string;
      readonly certificates: readonly CertificateView[];
      readonly current: LibraryCertificateView | undefined;
      readonly suggestedOrigins: readonly string[];
    }
  | { readonly type: 'cancel-mode' }
  | { readonly type: 'library-error'; readonly message: string | null }
  | { readonly type: 'library-listing-failed'; readonly message: string }
  | { readonly type: 'library-notice'; readonly message: string | null }
  | { readonly type: 'library-notice-drawn' }
  | {
      readonly type: 'certificates-loaded';
      readonly entries: readonly CertificateView[];
      /** The entry to highlight, for example the one just imported. */
      readonly selectId?: string;
    }
  | { readonly type: 'certificates-error'; readonly message: string | null }
  | { readonly type: 'begin-certificate-import' }
  | { readonly type: 'import-password-cleared' }
  | {
      readonly type: 'import-inspected';
      readonly token: string;
      readonly suggestedLabel: string;
      readonly preview: CertificatePreviewView;
    }
  | {
      readonly type: 'certificate-delete-requested';
      readonly id: string;
      readonly label: string;
      readonly assignedCount: number;
    }
  | { readonly type: 'toggle-timing' }
  | { readonly type: 'timeline-opened'; readonly recording: Recording }
  | { readonly type: 'editor-opened'; readonly opened: EditableRecording }
  | { readonly type: 'editor'; readonly change: EditorChange }
  | {
      readonly type: 'run-inputs-opened';
      readonly name: string;
      readonly slug: string;
      readonly timing: ReplayTiming;
      readonly today: string;
      readonly inputs: readonly InputDeclaration[];
    }
  /** The value of input `name` was refused; `null` when no field is to blame. */
  | {
      readonly type: 'run-inputs-invalid';
      readonly name: string | null;
      readonly message: string;
    }
  /** Every value resolved: the typed texts are kept for this session. */
  | { readonly type: 'run-inputs-remembered' }
  | {
      readonly type: 'replay-started';
      readonly recording: Recording;
      readonly view: ReplayView;
      readonly warnings: readonly string[];
      readonly timing: ReplayTiming;
    }
  | { readonly type: 'replay-updated'; readonly view: ReplayView }
  | { readonly type: 'mcp-loaded'; readonly view: McpView }
  | { readonly type: 'mcp-error'; readonly message: string | null }
  | { readonly type: 'mcp-mode'; readonly mode: McpMode }
  | {
      readonly type: 'changes-loaded';
      readonly entries: readonly ChangeView[];
      readonly notice: string | null;
    }
  | { readonly type: 'changes-error'; readonly message: string | null }
  | { readonly type: 'changes-mode'; readonly mode: ChangesMode }
  | { readonly type: 'quit' };
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
