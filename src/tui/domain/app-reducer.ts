import type { AppAction } from './app-action.ts';
import type { AppState, LibraryScreen, RecordingScreen } from './app-state.ts';
import { MAIN_MENU_ITEMS } from './main-menu-items.ts';
import {
  beginBrowserChange,
  changeBrowsersFailed,
  changeBrowsersLoaded,
  cycleChange,
  switchChangeField,
} from './reduce-browser-change.ts';
import {
  beginDelete,
  beginRename,
  cancelMode,
  libraryError,
  libraryListingFailed,
  libraryLoaded,
  libraryNotice,
  libraryNoticeDrawn,
  moveListSelection,
  onLibrary,
  pageListSelection,
  resizeLists,
  timelineOpened,
  toggleReplayTiming,
} from './reduce-library.ts';
import {
  browsersFailed,
  browsersLoaded,
  cycleOption,
  editFormText,
  formCertificatesLoaded,
  onForm,
  switchFormField,
} from './reduce-form.ts';
import {
  onRecording,
  recordingRestartFailed,
  recordingRestarted,
  recordingRestarting,
  recordingStarted,
  recordingUpdated,
  setConfirmingDiscard,
  setConfirmingRestart,
  setStopping,
} from './reduce-recording.ts';
import {
  certificateAssignOpened,
  cycleAssignCertificate,
  editAssignOrigins,
  switchAssignField,
} from './reduce-certificate-assign.ts';
import {
  beginCertificateImport,
  beginCertificateRename,
  cancelCertificatesMode,
  certificateDeleteRequested,
  certificatesError,
  certificatesLoaded,
  dropImportSecrets,
  editCertificates,
  importInspected,
  importPasswordCleared,
  moveCertificates,
  pageCertificates,
  resizeCertificates,
  switchImportField,
} from './reduce-certificates.ts';
import {
  setupFailed,
  setupInstalling,
  setupOutput,
  setupReady,
} from './reduce-setup.ts';
import {
  changesError,
  changesLoaded,
  changesMode,
  moveChanges,
} from './reduce-changes.ts';
import { mcpError, mcpLoaded, mcpMode, moveMcp } from './reduce-mcp.ts';
import { carryNotice } from './pending-notice.ts';
import {
  editEditorText,
  editorOpened,
  moveEditorCursor,
  pageEditorCursor,
  reduceEditor,
  resizeEditor,
} from './reduce-editor.ts';
import {
  cycleRunInputs,
  editRunInputs,
  moveRunInputs,
  rememberRunInputs,
  runInputsInvalid,
  runInputsOpened,
} from './reduce-run-inputs.ts';
import type { ReducerHandlers } from './reducer-handlers.ts';
import { updateScreen } from './screen-update.ts';
import { applyEdit } from './text-input.ts';
import { listRowsFor } from './viewport.ts';
import type { TextEdit } from './intent.ts';
import { screenFor } from './screen-for.ts';
import { editReplayPrompt, replayUpdated } from './reduce-replay.ts';
import { flattenSteps } from '../../shared/domain/recording-event.ts';

const INITIAL_TERMINAL_ROWS = 24;
const LAST_MENU_INDEX = MAIN_MENU_ITEMS.length - 1;

export function initialState(): AppState {
  return {
    screen: {
      kind: 'setup',
      phase: 'checking',
      lines: [],
      manualCommand: null,
      exitCode: null,
      browsers: [],
    },
    nowMs: 0,
    listRows: listRowsFor(INITIAL_TERMINAL_ROWS),
    linuxHint: null,
    isBrowserAvailable: true,
    isBundledMissing: false,
    detectedBrowsers: [],
    isQuitting: false,
  };
}

function moveSelection(state: AppState, delta: number): AppState {
  const menu = updateScreen(state, 'main-menu', (screen) => ({
    ...screen,
    selected: Math.min(Math.max(screen.selected + delta, 0), LAST_MENU_INDEX),
  }));
  const lists = moveCertificates(moveListSelection(menu, delta), delta);
  const stepped = moveRunInputs(moveEditorCursor(lists, delta), delta);
  return moveChanges(moveMcp(stepped, delta), delta);
}

function editLibrary(screen: LibraryScreen, edit: TextEdit): LibraryScreen {
  if (screen.mode.kind !== 'rename') return screen;
  return {
    ...screen,
    error: null,
    mode: { kind: 'rename', field: applyEdit(screen.mode.field, edit) },
  };
}

function editPrompt(screen: RecordingScreen, edit: TextEdit): RecordingScreen {
  if (screen.pendingDialog?.dialogType !== 'prompt') return screen;
  return { ...screen, promptText: applyEdit(screen.promptText, edit) };
}

function editText(state: AppState, edit: TextEdit): AppState {
  const form = editFormText(state, edit);
  const library = onLibrary(form, (screen) => editLibrary(screen, edit));
  const prompt = onRecording(library, (screen) => editPrompt(screen, edit));
  const editor = editEditorText(editReplayPrompt(prompt, edit), edit);
  const assigned = editAssignOrigins(editCertificates(editor, edit), edit);
  return editRunInputs(assigned, edit);
}

const handlers: ReducerHandlers = {
  tick: (state, action) => ({ ...state, nowMs: action.nowMs }),
  resize: (state, action) =>
    resizeEditor(
      resizeCertificates(resizeLists(state, action.listRows), action.listRows),
      action.listRows,
    ),
  'setup-output': (state, action) => setupOutput(state, action.line),
  'setup-installing': setupInstalling,
  'setup-ready': (state, action) =>
    setupReady(state, action.linuxHint, action.browsers),
  'setup-failed': (state, action) => setupFailed(state, action),
  navigate: (state, action) => ({
    ...dropImportSecrets(state),
    screen: screenFor(action.target),
  }),
  'move-selection': (state, action) => moveSelection(state, action.delta),
  'page-selection': (state, action) =>
    pageEditorCursor(
      pageCertificates(
        pageListSelection(state, action.direction),
        action.direction,
      ),
      action.direction,
    ),
  'switch-field': (state) =>
    moveRunInputs(
      switchAssignField(
        switchImportField(switchChangeField(switchFormField(state))),
      ),
      1,
    ),
  'cycle-option': (state, action) =>
    cycleRunInputs(
      cycleAssignCertificate(
        cycleChange(cycleOption(state, action.delta), action.delta),
        action.delta,
      ),
      action.delta,
    ),
  'certificate-assign-opened': (state, action) =>
    certificateAssignOpened(state, action),
  'browsers-loaded': (state, action) =>
    changeBrowsersLoaded(
      browsersLoaded(state, action.browsers),
      action.browsers,
    ),
  'browsers-failed': (state, action) =>
    changeBrowsersFailed(browsersFailed(state, action.message), action.message),
  'form-certificates-loaded': (state, action) =>
    formCertificatesLoaded(state, action.certificates),
  'edit-text': (state, action) => editText(state, action.edit),
  'form-error': (state, action) =>
    onForm(state, (screen) => ({ ...screen, error: action.message })),
  'recording-started': (state, action) => recordingStarted(state, action),
  'recording-updated': (state, action) =>
    recordingUpdated(state, action.update),
  'recording-stopping': setStopping,
  'request-discard': (state) => setConfirmingDiscard(state, true),
  'cancel-discard': (state) => setConfirmingDiscard(state, false),
  'request-restart': (state) => setConfirmingRestart(state, true),
  'cancel-restart': (state) => setConfirmingRestart(state, false),
  'recording-restarting': recordingRestarting,
  'recording-restarted': recordingRestarted,
  'recording-restart-failed': (state, action) =>
    recordingRestartFailed(state, action.message),
  'library-loaded': (state, action) => libraryLoaded(state, action.entries),
  'certificates-loaded': (state, action) =>
    certificatesLoaded(state, action.entries, action.selectId),
  'certificates-error': (state, action) =>
    certificatesError(state, action.message),
  'begin-certificate-import': beginCertificateImport,
  'import-password-cleared': importPasswordCleared,
  'import-inspected': (state, action) => importInspected(state, action),
  'certificate-delete-requested': (state, action) =>
    certificateDeleteRequested(state, action),
  'begin-rename': (state) => beginCertificateRename(beginRename(state)),
  'begin-delete': beginDelete,
  'begin-browser-change': beginBrowserChange,
  'cancel-mode': (state) => cancelCertificatesMode(cancelMode(state)),
  'library-error': (state, action) => libraryError(state, action.message),
  'library-listing-failed': (state, action) =>
    libraryListingFailed(state, action.message),
  'library-notice': (state, action) => libraryNotice(state, action.message),
  'library-notice-drawn': libraryNoticeDrawn,
  'toggle-timing': toggleReplayTiming,
  'timeline-opened': (state, action) => timelineOpened(state, action.recording),
  'editor-opened': (state, action) => editorOpened(state, action.opened),
  editor: (state, action) => reduceEditor(state, action.change),
  'run-inputs-opened': runInputsOpened,
  'run-inputs-invalid': (state, action) =>
    runInputsInvalid(state, action.name, action.message),
  'run-inputs-remembered': rememberRunInputs,
  'replay-started': (state, action) => ({
    ...state,
    screen: {
      kind: 'replay',
      name: action.recording.name,
      browser: action.recording.browser,
      warnings: action.warnings,
      // Progress numbers every step of every branch in run order.
      events: flattenSteps(action.recording.events),
      view: action.view,
      timing: action.timing,
      startedAtMs: state.nowMs,
    },
  }),
  'replay-updated': (state, action) => replayUpdated(state, action.view),
  'mcp-loaded': (state, action) => mcpLoaded(state, action.view),
  'mcp-error': (state, action) => mcpError(state, action.message),
  'mcp-mode': (state, action) => mcpMode(state, action.mode),
  'changes-loaded': (state, action) =>
    changesLoaded(state, action.entries, action.notice),
  'changes-error': (state, action) => changesError(state, action.message),
  'changes-mode': (state, action) => changesMode(state, action.mode),
  quit: (state) => ({ ...dropImportSecrets(state), isQuitting: true }),
};

/** The whole app state machine: pure, so the controller is the only IO. */
export function appReducer(state: AppState, action: AppAction): AppState {
  const handler = handlers[action.type] as (
    current: AppState,
    next: AppAction,
  ) => AppState;
  return carryNotice(state, handler(state, action), action);
}
