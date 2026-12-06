import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  RecordingScreen,
} from '../../../src/tui/domain/app-state.ts';
import {
  recordingScreen,
  recordingUpdateView,
} from '../../support/tui-fixtures.ts';

const EVENT: RecordingEvent = {
  kind: 'goto',
  offsetMs: 10,
  pageId: 'page1',
  url: 'https://example.test/',
};

const NEW_EVENT: RecordingEvent = {
  kind: 'goto',
  offsetMs: 20,
  pageId: 'page1',
  url: 'https://example.test/restarted',
};

const NEW_DIALOG = {
  dialogType: 'confirm',
  message: 'Continue?',
  defaultValue: '',
} as const;

function at(screen: RecordingScreen, nowMs: number): AppState {
  return { ...initialState(), screen, nowMs };
}

function reduce(state: AppState, ...actions: AppAction[]): RecordingScreen {
  return actions.reduce(appReducer, state).screen as RecordingScreen;
}

function tick(nowMs: number): AppAction {
  return { type: 'tick', nowMs };
}

describe('src/tui/domain/reduce-recording.ts pause and restart', () => {
  it('opens and cancels the restart confirm without touching events, clock or pause', () => {
    const paused = recordingScreen({
      events: [EVENT],
      startedAtMs: 100,
      pausedAtMs: 400,
    });
    const asking = reduce(at(paused, 500), { type: 'request-restart' });
    expect(asking).toEqual({ ...paused, isConfirmingRestart: true });
    const backed = reduce(at(asking, 500), { type: 'cancel-restart' });
    expect(backed).toEqual(paused);
  });

  it('freezes the clock when an update reports a pause and moves it forward on resume', () => {
    const recording = recordingScreen({ startedAtMs: 1000 });
    const paused = reduce(at(recording, 4000), {
      type: 'recording-updated',
      update: recordingUpdateView({ isPaused: true }),
    });
    expect(paused.pausedAtMs).toBe(4000);
    const resumed = reduce(at(paused, 4000), tick(34_000), {
      type: 'recording-updated',
      update: recordingUpdateView({ isPaused: false }),
    });
    expect(resumed.pausedAtMs).toBeNull();
    expect(resumed.startedAtMs).toBe(31_000);
  });

  it('keeps the pause start across later paused updates', () => {
    const paused = recordingScreen({ pausedAtMs: 4000 });
    const next = reduce(at(paused, 9000), {
      type: 'recording-updated',
      update: recordingUpdateView({ isPaused: true }),
    });
    expect(next.pausedAtMs).toBe(4000);
  });

  it('follows the crash flag of the update both ways', () => {
    const crashed = reduce(at(recordingScreen(), 0), {
      type: 'recording-updated',
      update: recordingUpdateView({ hasCrashedPage: true }),
    });
    expect(crashed.hasCrashedPage).toBe(true);
    const cleared = reduce(at(crashed, 0), {
      type: 'recording-updated',
      update: recordingUpdateView({ hasCrashedPage: false }),
    });
    expect(cleared.hasCrashedPage).toBe(false);
  });

  it('shows the restart as running with an empty timeline and a reset clock', () => {
    const confirming = recordingScreen({
      events: [EVENT],
      startedAtMs: 100,
      pausedAtMs: 400,
      isConfirmingRestart: true,
    });
    const screen = reduce(at(confirming, 900), {
      type: 'recording-restarting',
    });
    expect(screen).toMatchObject({
      isRestarting: true,
      isConfirmingRestart: false,
      events: [],
      startedAtMs: 900,
      restartError: null,
    });
  });

  it('preserves capture state published before restart completion', () => {
    const before = recordingScreen({
      events: [EVENT],
      pausedAtMs: 400,
      startedAtMs: 100,
      hasCrashedPage: true,
    });
    const restarting = reduce(at(before, 900), {
      type: 'recording-restarting',
    });
    expect(restarting).toMatchObject({ events: [], isRestarting: true });
    const updated = reduce(at(restarting, 1000), {
      type: 'recording-updated',
      update: recordingUpdateView({
        events: [NEW_EVENT],
        pendingDialog: NEW_DIALOG,
        hasCrashedPage: true,
      }),
    });
    const screen = reduce(at(updated, 1200), {
      type: 'recording-restarted',
    });
    expect(screen).toMatchObject({
      isRestarting: false,
      restartError: null,
      hasCrashedPage: true,
      pausedAtMs: null,
      startedAtMs: 1200,
      events: [NEW_EVENT],
      pendingDialog: NEW_DIALOG,
    });
  });

  it('records the failure message and stays on the recording screen', () => {
    const state = at(recordingScreen({ isRestarting: true }), 0);
    const failed = appReducer(state, {
      type: 'recording-restart-failed',
      message: 'launch failed',
    });
    expect(failed.screen).toMatchObject({
      kind: 'recording',
      isRestarting: false,
      restartError: 'launch failed',
    });
    const retried = reduce(failed, { type: 'recording-restarting' });
    expect(retried.restartError).toBeNull();
    expect(retried.isRestarting).toBe(true);
  });

  it('leaves stop and discard confirms as they were', () => {
    const stopping = reduce(at(recordingScreen(), 0), {
      type: 'recording-stopping',
    });
    expect(stopping.isStopping).toBe(true);
    const asking = reduce(at(recordingScreen(), 0), {
      type: 'request-discard',
    });
    expect(asking).toMatchObject({
      isConfirmingDiscard: true,
      isConfirmingRestart: false,
    });
  });
});
