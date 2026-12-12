import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { EditorScreen } from '../../../src/tui/domain/app-state.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import {
  clickAt,
  recordingWith,
  validEntry,
} from '../../support/tui-fixtures.ts';

interface DialogSpec {
  readonly type: 'confirm' | 'prompt';
  readonly ordinal: number;
  readonly action?: 'dismiss';
}

function dialog(offsetMs: number, spec: DialogSpec): RecordingEvent {
  const isPrompt = spec.type === 'prompt';
  return {
    kind: 'dialog',
    offsetMs,
    pageId: 'page1',
    dialogType: spec.type,
    message: isPrompt ? 'Name?' : 'Delete it?',
    defaultValue: isPrompt ? 'Ana' : '',
    ordinal: spec.ordinal,
    action: spec.action ?? null,
    promptText: null,
  };
}

function setup(events: readonly RecordingEvent[]) {
  const fake = createFakeServices();
  fake.entries = [validEntry('checkout-flow', 'Checkout flow')];
  fake.recording = recordingWith(events);
  const store = createAppStore();
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  return { fake, store, controller, press };
}

type Harness = ReturnType<typeof setup>;

async function openEditor(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(named('down'), named('return'), char('e'));
}

function editor(harness: Harness): EditorScreen {
  const { screen } = harness.store.getState();
  if (screen.kind !== 'editor') throw new Error(`on ${screen.kind}`);
  return screen;
}

const answersOf = (harness: Harness): unknown[] =>
  editor(harness).draft.events.flatMap((event) =>
    event.kind === 'dialog' ? [[event.action, event.promptText]] : [],
  );

describe('src/tui/application/editor-flow.ts (dialog answers)', () => {
  it('asks for the missing answer before saving, at the dialog step', async () => {
    const harness = setup([
      clickAt(0, 'Open'),
      dialog(500, { type: 'confirm', ordinal: 1 }),
    ]);
    await openEditor(harness);
    await harness.press(char('s'));
    expect(editor(harness).mode).toMatchObject({ kind: 'dialog-answer' });
    expect(editor(harness).cursor.selected).toBe(1);
    expect(harness.fake.savedSteps).toHaveLength(0);
  });

  it('saves with the accepted answer once a confirm is answered', async () => {
    const harness = setup([dialog(500, { type: 'confirm', ordinal: 1 })]);
    await openEditor(harness);
    await harness.press(char('s'), char('a'));
    expect(harness.fake.savedSteps).toHaveLength(1);
    expect(harness.fake.savedSteps[0]?.steps.events).toMatchObject([
      { kind: 'dialog', action: 'accept', promptText: null },
    ]);
  });

  it('dismisses a confirm with d', async () => {
    const harness = setup([dialog(500, { type: 'confirm', ordinal: 1 })]);
    await openEditor(harness);
    await harness.press(char('s'), char('d'));
    expect(harness.fake.savedSteps[0]?.steps.events).toMatchObject([
      { action: 'dismiss' },
    ]);
  });

  it('starts a prompt at its default value and saves the typed text', async () => {
    const harness = setup([dialog(500, { type: 'prompt', ordinal: 1 })]);
    await openEditor(harness);
    await harness.press(char('s'), char('!'), named('return'));
    expect(harness.fake.savedSteps[0]?.steps.events).toMatchObject([
      { action: 'accept', promptText: 'Ana!' },
    ]);
  });

  it('dismisses a prompt with ctrl+d without a text', async () => {
    const harness = setup([dialog(500, { type: 'prompt', ordinal: 1 })]);
    await openEditor(harness);
    await harness.press(char('s'), named('d', { ctrl: true }));
    expect(harness.fake.savedSteps[0]?.steps.events).toMatchObject([
      { action: 'dismiss', promptText: null },
    ]);
  });

  it('asks for each missing answer in turn, then saves', async () => {
    const harness = setup([
      dialog(100, { type: 'confirm', ordinal: 1 }),
      dialog(200, { type: 'confirm', ordinal: 2 }),
    ]);
    await openEditor(harness);
    await harness.press(char('s'), char('a'));
    expect(harness.fake.savedSteps).toHaveLength(0);
    expect(editor(harness).cursor.selected).toBe(1);
    await harness.press(char('d'));
    expect(harness.fake.savedSteps[0]?.steps.events).toMatchObject([
      { action: 'accept' },
      { action: 'dismiss' },
    ]);
  });

  it('keeps an answer already recorded and asks for nothing', async () => {
    const harness = setup([
      dialog(100, { type: 'confirm', ordinal: 1, action: 'dismiss' }),
    ]);
    await openEditor(harness);
    await harness.press(char('s'));
    expect(editor(harness).mode.kind).toBe('browse');
    expect(harness.fake.savedSteps).toHaveLength(0);
  });

  it('cancels the save with esc and leaves the dialog unanswered', async () => {
    const harness = setup([dialog(500, { type: 'confirm', ordinal: 1 })]);
    await openEditor(harness);
    await harness.press(char('s'), named('escape'));
    expect(editor(harness).mode.kind).toBe('browse');
    expect(answersOf(harness)).toEqual([[null, null]]);
    expect(harness.fake.savedSteps).toHaveLength(0);
  });

  it('counts an answer as one undo step', async () => {
    const harness = setup([dialog(500, { type: 'confirm', ordinal: 1 })]);
    harness.fake.saveStepsError = new Error('disk full');
    await openEditor(harness);
    await harness.press(char('s'), char('a'));
    expect(answersOf(harness)).toEqual([['accept', null]]);
    await harness.press(char('u'));
    expect(answersOf(harness)).toEqual([[null, null]]);
  });
});
