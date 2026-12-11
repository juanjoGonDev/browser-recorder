import type { AppAction } from './app-action.ts';
import type { AppState, RecordingScreen } from './app-state.ts';
import type { RecordingUpdateView } from './app-views.ts';
import { updateScreen } from './screen-update.ts';
import { emptyField } from './text-input.ts';

type RecordingUpdate = (screen: RecordingScreen) => RecordingScreen;

export function onRecording(
  state: AppState,
  update: RecordingUpdate,
): AppState {
  return updateScreen(state, 'recording', update);
}

export function recordingStarted(
  state: AppState,
  started: Extract<AppAction, { type: 'recording-started' }>,
): AppState {
  return {
    ...state,
    screen: {
      kind: 'recording',
      name: started.name,
      browser: started.browser,
      warnings: started.warnings,
      startedAtMs: state.nowMs,
      events: [],
      pendingDialog: null,
      promptText: emptyField(),
      isConfirmingDiscard: false,
      isStopping: false,
      pausedAtMs: null,
      isConfirmingRestart: false,
      isRestarting: false,
      restartError: null,
      hasCrashedPage: false,
    },
  };
}

/**
 * Follows the pause the run reports: the clock freezes at the first paused
 * update and resume moves the start forward by the time spent paused.
 */
function pauseClock(
  screen: RecordingScreen,
  isPaused: boolean,
  nowMs: number,
): Pick<RecordingScreen, 'pausedAtMs' | 'startedAtMs'> {
  const { pausedAtMs, startedAtMs } = screen;
  if (isPaused) return { pausedAtMs: pausedAtMs ?? nowMs, startedAtMs };
  if (pausedAtMs === null) return { pausedAtMs, startedAtMs };
  return { pausedAtMs: null, startedAtMs: startedAtMs + (nowMs - pausedAtMs) };
}

export function recordingUpdated(
  state: AppState,
  update: RecordingUpdateView,
): AppState {
  return onRecording(state, (screen) => {
    const dialog = update.pendingDialog;
    const isNewDialog = dialog !== null && dialog !== screen.pendingDialog;
    return {
      ...screen,
      ...pauseClock(screen, update.isPaused, state.nowMs),
      ...(update.warnings === undefined ? {} : { warnings: update.warnings }),
      hasCrashedPage: update.hasCrashedPage,
      events: update.events,
      pendingDialog: dialog,
      promptText: isNewDialog
        ? emptyField(dialog.defaultValue)
        : screen.promptText,
    };
  });
}

export function setStopping(state: AppState): AppState {
  return onRecording(state, (screen) => ({ ...screen, isStopping: true }));
}

export function setConfirmingDiscard(
  state: AppState,
  isConfirmingDiscard: boolean,
): AppState {
  return onRecording(state, (screen) => ({ ...screen, isConfirmingDiscard }));
}

export function setConfirmingRestart(
  state: AppState,
  isConfirmingRestart: boolean,
): AppState {
  return onRecording(state, (screen) => ({ ...screen, isConfirmingRestart }));
}

/** A restart starts from an empty draft, so the clock and timeline reset. */
export function recordingRestarting(state: AppState): AppState {
  return onRecording(state, (screen) => ({
    ...screen,
    isRestarting: true,
    isConfirmingRestart: false,
    restartError: null,
    events: [],
    startedAtMs: state.nowMs,
  }));
}

export function recordingRestarted(state: AppState): AppState {
  return onRecording(state, (screen) => ({
    ...screen,
    isRestarting: false,
    restartError: null,
    pausedAtMs: null,
    startedAtMs: state.nowMs,
  }));
}

export function recordingRestartFailed(
  state: AppState,
  message: string,
): AppState {
  return onRecording(state, (screen) => ({
    ...screen,
    isRestarting: false,
    restartError: message,
  }));
}
