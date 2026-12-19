import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { RecordingScreen } from '../../../src/tui/domain/app-state.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { recordingUpdateView } from '../../support/tui-fixtures.ts';

function setup() {
  const fake = createFakeServices();
  const store = createAppStore();
  const clock = createFakeClock(1000);
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(clock),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  function recording(): RecordingScreen {
    const { screen } = store.getState();
    if (screen.kind !== 'recording') throw new Error(`on ${screen.kind}`);
    return screen;
  }
  return { fake, store, clock, controller, press, recording };
}

type Harness = ReturnType<typeof setup>;

const EVENT: RecordingEvent = {
  kind: 'goto',
  offsetMs: 10,
  pageId: 'page1',
  url: 'https://example.test/before-restart',
};

async function startRecording(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(named('return'));
  for (const letter of 'Demo') await harness.press(char(letter));
  await harness.press(named('return'));
}

async function startPaused(
  harness: Harness,
  events: readonly RecordingEvent[] = [],
): Promise<void> {
  await startRecording(harness);
  if (events.length > 0) {
    harness.fake.live.emit(recordingUpdateView({ events }));
  }
  await harness.press(char('p'));
  harness.fake.live.emit(recordingUpdateView({ events, isPaused: true }));
}

describe('src/tui/application/recording-flow.ts pause and restart', () => {
  it('pauses and resumes the run by the screen state, syncing the clock first', async () => {
    const harness = setup();
    await startRecording(harness);
    harness.clock.advance(4000);
    await harness.press(char('p'));
    expect(harness.fake.live.pauseCount).toBe(1);
    expect(harness.store.getState().nowMs).toBe(5000);
    harness.fake.live.emit(recordingUpdateView({ isPaused: true }));
    expect(harness.recording().pausedAtMs).toBe(5000);
    harness.clock.advance(30_000);
    await harness.press(char('p'));
    expect(harness.fake.live.resumeCount).toBe(1);
    expect(harness.fake.live.pauseCount).toBe(1);
    harness.clock.advance(199);
    harness.fake.live.emit(recordingUpdateView({ isPaused: false }));
    expect(harness.recording().pausedAtMs).toBeNull();
    expect(harness.recording().startedAtMs).toBe(31_199);
  });

  it('does not offer a restart while recording', async () => {
    const harness = setup();
    await startRecording(harness);
    await harness.press(char('r'));
    expect(harness.recording().isConfirmingRestart).toBe(false);
    expect(harness.fake.live.restartCount).toBe(0);
  });

  it('asks before restarting while paused and keeps the run on n', async () => {
    const harness = setup();
    await startPaused(harness);
    await harness.press(char('r'));
    expect(harness.recording().isConfirmingRestart).toBe(true);
    expect(harness.fake.live.restartCount).toBe(0);
    await harness.press(char('n'));
    expect(harness.recording()).toMatchObject({
      isConfirmingRestart: false,
      pausedAtMs: 1000,
    });
    expect(harness.fake.live.restartCount).toBe(0);
  });

  it('restarts once on y and shows the recording running again', async () => {
    const harness = setup();
    await startPaused(harness, [EVENT]);
    expect(harness.recording().events).toEqual([EVENT]);
    harness.clock.advance(9000);
    await harness.press(char('r'), char('y'));
    expect(harness.fake.live.restartCount).toBe(1);
    expect(harness.recording()).toMatchObject({
      isRestarting: false,
      isConfirmingRestart: false,
      restartError: null,
      pausedAtMs: null,
      startedAtMs: 10_000,
      events: [],
    });
    expect(harness.fake.live.discardCount).toBe(0);
  });

  it('keeps the screen and reports the failure when the restart rejects', async () => {
    const harness = setup();
    await startPaused(harness);
    harness.fake.live.restartError = new Error(
      'The empty restart snapshot could not be saved: disk full',
    );
    await harness.press(char('r'), char('y'));
    expect(harness.recording()).toMatchObject({
      isRestarting: false,
      restartError: 'The empty restart snapshot could not be saved: disk full',
    });
  });

  it('retries with r after a failure without asking, then recovers', async () => {
    const harness = setup();
    await startPaused(harness);
    harness.fake.live.restartError = new Error('launch failed');
    await harness.press(char('r'), char('y'));
    harness.fake.live.restartError = null;
    await harness.press(char('r'));
    expect(harness.fake.live.restartCount).toBe(2);
    expect(harness.recording()).toMatchObject({
      restartError: null,
      isConfirmingRestart: false,
    });
  });

  it('ignores s and p after a failure and discards through the confirm', async () => {
    const harness = setup();
    await startPaused(harness);
    harness.fake.live.restartError = new Error('launch failed');
    await harness.press(char('r'), char('y'));
    await harness.press(char('s'), char('p'));
    expect(harness.fake.live.stopCount).toBe(0);
    expect(harness.fake.live.pauseCount).toBe(1);
    await harness.press(char('x'));
    expect(harness.fake.live.discardCount).toBe(0);
    await harness.press(char('y'));
    expect(harness.fake.live.discardCount).toBe(1);
    expect(harness.store.getState().screen.kind).toBe('library');
  });

  it('routes y to the discard when a discard confirm is open', async () => {
    const harness = setup();
    await startPaused(harness);
    await harness.press(char('x'), char('y'));
    expect(harness.fake.live.discardCount).toBe(1);
    expect(harness.fake.live.restartCount).toBe(0);
  });

  it('ignores keys while a restart is running', async () => {
    const harness = setup();
    await startPaused(harness);
    let finish: () => void = () => undefined;
    harness.fake.live.restart = () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      });
    await harness.press(char('r'));
    const pending = harness.press(char('y'));
    await Promise.resolve();
    expect(harness.recording().isRestarting).toBe(true);
    await harness.press(char('s'), char('p'), char('x'));
    expect(harness.fake.live.stopCount).toBe(0);
    expect(harness.fake.live.resumeCount).toBe(0);
    finish();
    await pending;
    expect(harness.recording().isRestarting).toBe(false);
  });

  it('keeps prompt typing while a resume drains, still ignoring other keys', async () => {
    const harness = setup();
    await startRecording(harness);
    const pendingDialog = {
      dialogType: 'prompt',
      message: 'Name?',
      defaultValue: '',
    } as const;
    harness.fake.live.emit(recordingUpdateView({ pendingDialog }));
    await harness.press(named('p', { ctrl: true }));
    harness.fake.live.emit(
      recordingUpdateView({ pendingDialog, isPaused: true }),
    );
    let finish: () => void = () => undefined;
    harness.fake.live.resume = () => {
      harness.fake.live.resumeCount += 1;
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    };
    const resuming = harness.press(named('p', { ctrl: true }));
    await harness.press(char('o'), char('k'), named('p', { ctrl: true }));
    finish();
    await resuming;
    expect(harness.recording().promptText.value).toBe('ok');
    expect(harness.fake.live.resumeCount).toBe(1);
  });

  it('freezes the prompt text while its answer is being submitted', async () => {
    const harness = setup();
    await startRecording(harness);
    const pendingDialog = {
      dialogType: 'prompt',
      message: 'Name?',
      defaultValue: '',
    } as const;
    harness.fake.live.emit(recordingUpdateView({ pendingDialog }));
    await harness.press(char('A'));
    let finish: () => void = () => undefined;
    harness.fake.live.respondToDialog = () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      });
    const answering = harness.press(named('return'));
    await harness.press(char('B'));
    const textWhileAnswering = harness.recording().promptText.value;
    finish();
    await answering;
    expect(textWhileAnswering).toBe('A');
  });

  it('keeps a submitted form as submitted while the recording starts', async () => {
    const harness = setup();
    await harness.controller.start();
    await harness.press(named('return'));
    for (const letter of 'Demo') await harness.press(char(letter));
    const submitting = harness.controller.handleKey(named('return'));
    const typing = harness.controller.handleKey(char('x'));
    const { screen } = harness.store.getState();
    const nameWhileStarting =
      screen.kind === 'new-recording' ? screen.name.value : null;
    await Promise.all([submitting, typing]);
    expect(nameWhileStarting).toBe('Demo');
    expect(harness.fake.startRequests).toMatchObject([{ name: 'Demo' }]);
  });

  it('stops and saves after a restart, back in the library', async () => {
    const harness = setup();
    await startPaused(harness);
    await harness.press(char('r'), char('y'));
    await harness.press(char('s'));
    expect(harness.fake.live.stopCount).toBe(1);
    expect(harness.store.getState().screen.kind).toBe('library');
  });

  it('never opens the form or a password prompt on a restart', async () => {
    const harness = setup();
    await startPaused(harness);
    await harness.press(char('r'), char('y'));
    expect(harness.store.getState().screen.kind).toBe('recording');
    expect(harness.fake.startRequests).toHaveLength(1);
  });
});
