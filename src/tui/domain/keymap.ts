import type {
  AppState,
  ChangesScreen,
  McpScreen,
  NewRecordingScreen,
  RecordingScreen,
  ReplayScreen,
  RunInputsScreen,
  Screen,
} from './app-state.ts';
import type { Intent } from './intent.ts';
import type { ScreenOf } from './screen-update.ts';
import { keyId, type KeyInput } from './key-input.ts';
import {
  forAssignCertificate,
  forCertificates,
} from './keymap-certificates.ts';
import { forEditor } from './keymap-editor.ts';
import { runInputRows } from './reduce-run-inputs.ts';
import { isTyping } from './values-form.ts';
import {
  ACCEPT,
  BACK,
  CONFIRM_KEYS,
  DISMISS,
  FORM_KEYS,
  LIST_KEYS,
  OPEN_LIBRARY,
  OPEN_MENU,
  PICKER_KEYS,
  DOWN,
  SUBMIT,
  SWITCH_FIELD,
  UP,
  QUIT,
  RENAME_KEYS,
  lookup,
  textOr,
  type KeyTable,
} from './key-tables.ts';

const MENU_KEYS: KeyTable = {
  ...LIST_KEYS,
  return: { kind: 'activate' },
  q: QUIT,
};

const LIBRARY_KEYS: KeyTable = {
  ...LIST_KEYS,
  return: { kind: 'replay-selected' },
  p: { kind: 'replay-selected' },
  h: { kind: 'toggle-timing' },
  t: { kind: 'show-timeline' },
  e: { kind: 'open-editor' },
  r: { kind: 'begin-rename' },
  d: { kind: 'begin-delete' },
  b: { kind: 'begin-browser-change' },
  c: { kind: 'begin-certificate-assign' },
  n: { kind: 'open', target: 'new-recording' },
  escape: { kind: 'open', target: 'main-menu' },
  q: QUIT,
};

const STOP_KEYS: KeyTable = {
  s: { kind: 'stop-recording' },
  x: { kind: 'request-discard' },
};
const RECORDING_KEYS: KeyTable = {
  ...STOP_KEYS,
  p: { kind: 'toggle-pause' },
};
const PAUSED_KEYS: KeyTable = {
  ...RECORDING_KEYS,
  r: { kind: 'request-restart' },
};
// Nothing is left to stop after a failed restart, so only retry or discard.
const FAILED_RESTART_KEYS: KeyTable = {
  r: { kind: 'request-restart' },
  x: { kind: 'request-discard' },
};
// A close failure keeps the old capture, and that one can still be saved.
const RETAINED_RESTART_KEYS: KeyTable = {
  ...FAILED_RESTART_KEYS,
  s: { kind: 'stop-recording' },
};

const DIALOG_KEYS: KeyTable = {
  a: ACCEPT,
  d: DISMISS,
  p: { kind: 'toggle-pause' },
};
const PAUSED_DIALOG_KEYS: KeyTable = {
  ...DIALOG_KEYS,
  r: { kind: 'request-restart' },
};
const PROMPT_KEYS: KeyTable = {
  return: ACCEPT,
  escape: DISMISS,
  'ctrl+p': { kind: 'toggle-pause' },
};
const PAUSED_PROMPT_KEYS: KeyTable = {
  ...PROMPT_KEYS,
  'ctrl+r': { kind: 'request-restart' },
};
const TIMELINE_KEYS: KeyTable = { ...LIST_KEYS, escape: BACK };
const RUNNING_REPLAY_KEYS: KeyTable = {
  c: { kind: 'cancel-replay' },
  escape: { kind: 'cancel-replay' },
};
const FINISHED_REPLAY_KEYS: KeyTable = { escape: BACK };
const REPLAY_DIALOG_KEYS: KeyTable = {
  a: ACCEPT,
  d: DISMISS,
  c: { kind: 'cancel-replay' },
};
const REPLAY_PROMPT_KEYS: KeyTable = { return: ACCEPT, escape: DISMISS };
const MCP_KEYS: KeyTable = {
  ...LIST_KEYS,
  r: { kind: 'toggle-grant', permission: 'read' },
  p: { kind: 'toggle-grant', permission: 'replay' },
  e: { kind: 'toggle-grant', permission: 'edit' },
  x: { kind: 'revoke-client' },
  f: { kind: 'begin-forget' },
  c: { kind: 'show-connect' },
  h: { kind: 'show-changes' },
  escape: OPEN_MENU,
  q: QUIT,
};
const CHANGES_LIST_KEYS: KeyTable = {
  up: UP,
  down: DOWN,
  return: SUBMIT,
  r: { kind: 'begin-restore' },
  escape: BACK,
  q: QUIT,
};
const CHANGES_DETAIL_KEYS: KeyTable = {
  r: { kind: 'begin-restore' },
  escape: BACK,
};
const MCP_CONNECT_KEYS: KeyTable = { escape: BACK, return: BACK, c: BACK };

function forSetup(screen: Screen, key: KeyInput): Intent | null {
  const isRetry = screen.kind === 'setup' && screen.phase === 'failed';
  if (isRetry && keyId(key) === 'return') return { kind: 'retry-setup' };
  if (isRetry && keyId(key) === 'l') return OPEN_LIBRARY;
  const canRecord = isRetry && screen.browsers.length > 0;
  if (canRecord && keyId(key) === 'm') return OPEN_MENU;
  return keyId(key) === 'q' ? QUIT : null;
}

/** Text fields edit; the two pickers only cycle their options. */
function forForm(screen: NewRecordingScreen, key: KeyInput): Intent | null {
  const isPicker =
    screen.focus === 'browser' ||
    screen.focus === 'profile' ||
    screen.focus === 'certificate';
  return isPicker ? lookup(PICKER_KEYS, key) : textOr(FORM_KEYS, key);
}

function forRecording(screen: RecordingScreen, key: KeyInput): Intent | null {
  if (screen.isStopping || screen.isRestarting) return null;
  if (screen.isConfirmingDiscard || screen.isConfirmingRestart) {
    return lookup(CONFIRM_KEYS, key);
  }
  if (screen.restartError !== null) {
    const keys =
      screen.events.length > 0 ? RETAINED_RESTART_KEYS : FAILED_RESTART_KEYS;
    return lookup(keys, key);
  }
  if (screen.pendingDialog !== null) return forPendingDialog(screen, key);
  return lookup(screen.pausedAtMs === null ? RECORDING_KEYS : PAUSED_KEYS, key);
}

function forPendingDialog(
  screen: RecordingScreen,
  key: KeyInput,
): Intent | null {
  const isPaused = screen.pausedAtMs !== null;
  const isPrompt = screen.pendingDialog?.dialogType === 'prompt';
  if (isPrompt) {
    return textOr(isPaused ? PAUSED_PROMPT_KEYS : PROMPT_KEYS, key);
  }
  return lookup(isPaused ? PAUSED_DIALOG_KEYS : DIALOG_KEYS, key);
}

function forLibrary(screen: Screen, key: KeyInput): Intent | null {
  if (screen.kind !== 'library') return null;
  switch (screen.mode.kind) {
    case 'browse':
      return lookup(LIBRARY_KEYS, key);
    case 'rename':
      return textOr(RENAME_KEYS, key);
    case 'confirm-delete':
      return lookup(CONFIRM_KEYS, key);
    case 'change-browser':
      return lookup(PICKER_KEYS, key);
    case 'assign-certificate':
      return forAssignCertificate(screen.mode, key);
  }
}

function forMcp(screen: McpScreen, key: KeyInput): Intent | null {
  switch (screen.mode) {
    case 'browse':
      return lookup(MCP_KEYS, key);
    case 'confirm-forget':
    case 'confirm-edit':
      return lookup(CONFIRM_KEYS, key);
    case 'connect':
      return lookup(MCP_CONNECT_KEYS, key);
  }
}

function forChanges(screen: ChangesScreen, key: KeyInput): Intent | null {
  switch (screen.mode) {
    case 'list':
      return lookup(CHANGES_LIST_KEYS, key);
    case 'detail':
      return lookup(CHANGES_DETAIL_KEYS, key);
    case 'confirm-restore':
      return lookup(CONFIRM_KEYS, key);
  }
}

const RUN_INPUT_KEYS: KeyTable = {
  up: UP,
  down: DOWN,
  tab: SWITCH_FIELD,
  return: SUBMIT,
  escape: BACK,
};
// Left and right move the caret of a typed field, or cycle a choice.
const RUN_CHOICE_KEYS: KeyTable = {
  ...RUN_INPUT_KEYS,
  left: { kind: 'cycle-option', delta: -1 },
  right: { kind: 'cycle-option', delta: 1 },
};

function forRunInputs(screen: RunInputsScreen, key: KeyInput): Intent | null {
  const rows = runInputRows(screen.inputs, screen.today);
  return isTyping(screen.form, rows)
    ? textOr(RUN_INPUT_KEYS, key)
    : lookup(RUN_CHOICE_KEYS, key);
}

function forReplay(screen: ReplayScreen, key: KeyInput): Intent | null {
  const isRunning = screen.view.status === 'running';
  const dialog = screen.view.pendingDialog ?? null;
  if (isRunning && dialog !== null) {
    return dialog.dialogType === 'prompt'
      ? textOr(REPLAY_PROMPT_KEYS, key)
      : lookup(REPLAY_DIALOG_KEYS, key);
  }
  return lookup(isRunning ? RUNNING_REPLAY_KEYS : FINISHED_REPLAY_KEYS, key);
}

type ScreenKeymap<K extends Screen['kind']> = (
  screen: ScreenOf<K>,
  key: KeyInput,
) => Intent | null;

/** One keymap per screen kind; a table keeps adding a screen to one line. */
const SCREEN_KEYMAPS: { readonly [K in Screen['kind']]: ScreenKeymap<K> } = {
  setup: forSetup,
  'main-menu': (_screen, key) => lookup(MENU_KEYS, key),
  'new-recording': forForm,
  recording: forRecording,
  library: forLibrary,
  certificates: forCertificates,
  mcp: forMcp,
  changes: forChanges,
  timeline: (_screen, key) => lookup(TIMELINE_KEYS, key),
  editor: forEditor,
  'run-inputs': forRunInputs,
  replay: forReplay,
};

function forScreen(screen: Screen, key: KeyInput): Intent | null {
  // The table pairs each kind with its keymap; TypeScript cannot correlate
  // the union on its own.
  const forKind = SCREEN_KEYMAPS[screen.kind] as ScreenKeymap<Screen['kind']>;
  return forKind(screen, key);
}

/** What a key press means on the current screen; pure, `null` when nothing. */
export function keymap(state: AppState, key: KeyInput): Intent | null {
  if (keyId(key) === 'ctrl+c') return QUIT;
  return forScreen(state.screen, key);
}
