import type {
  AppState,
  NewRecordingScreen,
  RecordingScreen,
  ReplayScreen,
  Screen,
} from './app-state.ts';
import type { Intent } from './intent.ts';
import { keyId, type KeyInput } from './key-input.ts';
import {
  forAssignCertificate,
  forCertificates,
} from './keymap-certificates.ts';
import { forEditor } from './keymap-editor.ts';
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

function forReplay(screen: ReplayScreen, key: KeyInput): Intent | null {
  const isRunning = screen.view.status === 'running';
  return lookup(isRunning ? RUNNING_REPLAY_KEYS : FINISHED_REPLAY_KEYS, key);
}

function forScreen(screen: Screen, key: KeyInput): Intent | null {
  switch (screen.kind) {
    case 'setup':
      return forSetup(screen, key);
    case 'main-menu':
      return lookup(MENU_KEYS, key);
    case 'new-recording':
      return forForm(screen, key);
    case 'recording':
      return forRecording(screen, key);
    case 'library':
      return forLibrary(screen, key);
    case 'certificates':
      return forCertificates(screen, key);
    case 'timeline':
      return lookup(TIMELINE_KEYS, key);
    case 'editor':
      return forEditor(screen, key);
    case 'replay':
      return forReplay(screen, key);
  }
}

/** What a key press means on the current screen; pure, `null` when nothing. */
export function keymap(state: AppState, key: KeyInput): Intent | null {
  if (keyId(key) === 'ctrl+c') return QUIT;
  return forScreen(state.screen, key);
}
