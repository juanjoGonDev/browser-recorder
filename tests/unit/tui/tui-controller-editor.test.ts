import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { EditorScreen } from '../../../src/tui/domain/app-state.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import {
  ACCEPT_TARGET,
  clickAt,
  clicks,
  recordingWith,
  validEntry,
  visibleIf,
} from '../../support/tui-fixtures.ts';

function setup() {
  const fake = createFakeServices();
  fake.entries = [validEntry('checkout-flow', 'Checkout flow')];
  fake.recording = recordingWith(clicks(3));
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

function descriptions(harness: Harness): string[] {
  return editor(harness).draft.events.map((event) =>
    event.kind === 'click' ? event.target.description : event.kind,
  );
}

describe('src/tui/application/editor-flow.ts', () => {
  it('opens the selected recording from the Library with e', async () => {
    const harness = setup();
    await openEditor(harness);
    expect(harness.fake.openedForEdit).toEqual(['checkout-flow']);
    expect(editor(harness).opened).toMatchObject({
      folder: 'checkout-flow',
      recording: harness.fake.recording,
    });
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
  });

  it('inserts a composite event after the selected step and undoes it', async () => {
    const harness = setup();
    await openEditor(harness);
    const event = JSON.stringify({
      kind: 'repeat',
      offsetMs: 500,
      pageId: 'page1',
      until: {
        predicate: {
          kind: 'element',
          target: {
            locator: { kind: 'css', selector: '#slot' },
            nth: null,
            framePath: [],
            description: 'slot',
          },
          state: 'visible',
        },
        windowMs: 5000,
      },
      maxIterations: 2,
      ifExhausted: 'fail',
      body: [{ kind: 'reload', offsetMs: 500, pageId: 'page1' }],
    });

    await harness.press(char('a'));
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(descriptions(harness)).toEqual([
      'Step 0',
      'repeat',
      'Step 1',
      'Step 2',
    ]);
    const repeat = editor(harness).draft.events[1];
    expect(
      repeat.kind === 'repeat' ? repeat.body.map((step) => step.kind) : [],
    ).toEqual(['reload']);
    expect(editor(harness).cursor.selected).toBe(1);
    await harness.press(char('u'));
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
  });

  it('lets an empty recording receive its first event', async () => {
    const harness = setup();
    harness.fake.recording = recordingWith([]);
    await openEditor(harness);
    const event = '{"kind":"reload","offsetMs":0,"pageId":"page1"}';

    await harness.press(char('a'));
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(descriptions(harness)).toEqual(['reload']);
    expect(editor(harness).cursor.selected).toBe(0);
  });

  it('inserts event kinds without a dedicated editor form', async () => {
    const harness = setup();
    await openEditor(harness);
    const event =
      '{"kind":"set-input-files","offsetMs":2500,"pageId":"page1","fileNames":["document.pdf"]}';

    await harness.press(named('down'), named('down'), char('a'));
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(editor(harness).error).toBeNull();
    expect(descriptions(harness)).toEqual([
      'Step 0',
      'Step 1',
      'Step 2',
      'set-input-files',
    ]);
    expect(editor(harness).cursor.selected).toBe(3);
  });

  it('refuses to insert a follow-up event without a triggering step', async () => {
    const harness = setup();
    harness.fake.recording = recordingWith([]);
    await openEditor(harness);
    const event =
      '{"kind":"set-input-files","offsetMs":0,"pageId":"page1","fileNames":["document.pdf"]}';

    await harness.press(char('a'));
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(editor(harness).mode.kind).toBe('insert-step');
    expect(editor(harness).error).toContain('would no longer follow');
    expect(editor(harness).draft.events).toEqual([]);
  });

  it('cancels the event composer without changing the draft', async () => {
    const harness = setup();
    await openEditor(harness);
    const draft = editor(harness).draft;

    await harness.press(char('a'), char('{'), named('escape'));

    expect(editor(harness).mode.kind).toBe('browse');
    expect(editor(harness).draft).toBe(draft);
    expect(editor(harness).history).toHaveLength(0);
  });

  it('inserts after a selected workflow block, not inside its children', async () => {
    const harness = setup();
    harness.fake.recording = recordingWith([
      visibleIf(0, [clickAt(500, 'Inside')]),
      clickAt(2000, 'After'),
    ]);
    await openEditor(harness);
    const event = '{"kind":"reload","offsetMs":1000,"pageId":"page1"}';

    await harness.press(char('a'));
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(editor(harness).draft.events.map((step) => step.kind)).toEqual([
      'if',
      'reload',
      'click',
    ]);
    expect(editor(harness).cursor.selected).toBe(2);
  });

  it('keeps malformed event JSON open with an inline error', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(char('a'), char('{'), named('return'));

    expect(editor(harness).mode.kind).toBe('insert-step');
    expect(editor(harness).error).toBe(
      'Enter a complete recording event as JSON.',
    );
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
  });

  it('keeps a loader-rejected event in the composer without changing the draft', async () => {
    const harness = setup();
    await openEditor(harness);
    harness.fake.checkError = 'events[1].pageId: must name an open tab';
    const event = '{"kind":"reload","offsetMs":500,"pageId":"page1"}';

    await harness.press(char('a'));
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(editor(harness).mode.kind).toBe('insert-step');
    expect(editor(harness).error).toBe(
      'events[1].pageId: must name an open tab',
    );
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
    expect(harness.fake.checked).toHaveLength(1);
  });

  it('refuses a new step on a tab that does not exist', async () => {
    const harness = setup();
    await openEditor(harness);
    const event = '{"kind":"reload","offsetMs":500,"pageId":"page2"}';

    await harness.press(char('a'));
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(editor(harness).mode.kind).toBe('insert-step');
    expect(editor(harness).error).toContain('tab 2');
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
  });

  it('extends duration when the inserted event is later than the old end', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(named('down'), named('down'), char('a'));
    const event = '{"kind":"reload","offsetMs":70000,"pageId":"page1"}';
    await harness.press(...Array.from(event, char));
    await harness.press(named('return'));

    expect(editor(harness).draft.durationMs).toBe(70000);
    expect(editor(harness).cursor.selected).toBe(3);
  });

  it('does not open an unreadable entry', async () => {
    const harness = setup();
    harness.fake.entries = [
      { kind: 'invalid', slug: 'broken', reason: 'Bad JSON' },
    ];
    await openEditor(harness);
    expect(harness.store.getState().screen.kind).toBe('library');
  });

  it('shows a failed load in the Library', async () => {
    const harness = setup();
    harness.fake.loadError = new Error('Unsupported schemaVersion 9.');
    await openEditor(harness);
    const { screen } = harness.store.getState();
    expect(screen).toMatchObject({
      kind: 'library',
      error: 'Unsupported schemaVersion 9.',
    });
  });

  it('saves the edited steps against the recording it opened', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(named('down'), char('d'), char('s'));
    expect(harness.fake.savedSteps).toHaveLength(1);
    const [call] = harness.fake.savedSteps;
    expect(call.opened.folder).toBe('checkout-flow');
    expect(call.opened.recording).toBe(harness.fake.recording);
    expect(call.steps.events.map((event) => event.offsetMs)).toEqual([0, 2000]);
    expect(editor(harness).notice).toBe('Saved.');
    expect(editor(harness).opened.revision).toBe('saved');
  });

  it('sends the declared inputs with the steps', async () => {
    const harness = setup();
    const from = {
      name: 'from',
      type: 'date',
      isRequired: false,
      default: { kind: 'relative', days: 1 },
    } as const;
    harness.fake.recording = { ...harness.fake.recording, inputs: [from] };
    await openEditor(harness);
    await harness.press(named('down'), char('d'), char('s'));
    expect(harness.fake.savedSteps[0]?.steps.inputs).toEqual([from]);
  });

  it('keeps a form open with the loader message when the check refuses it', async () => {
    const harness = setup();
    await openEditor(harness);
    harness.fake.checkError = 'events[0].offsetMs: too late';
    await harness.press(char('p'), named('backspace'), char('2'));
    await harness.press(named('return'));
    expect(editor(harness).mode.kind).toBe('edit');
    expect(editor(harness).error).toBe('events[0].offsetMs: too late');
    expect(editor(harness).history).toHaveLength(0);
    expect(harness.fake.checked).toHaveLength(1);
    harness.fake.checkError = null;
    await harness.press(named('return'));
    expect(editor(harness).mode.kind).toBe('browse');
    expect(editor(harness).history).toHaveLength(1);
  });

  it('writes nothing when there is nothing to save', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(char('s'));
    expect(harness.fake.savedSteps).toEqual([]);
    expect(editor(harness).notice).toBe('No changes to save.');
  });

  it('keeps the draft and shows why a save failed', async () => {
    const harness = setup();
    harness.fake.saveStepsError = new Error(
      'The recording changed on disk since it was opened.',
    );
    await openEditor(harness);
    await harness.press(char('d'), char('s'));
    expect(editor(harness).error).toBe(
      'The recording changed on disk since it was opened.',
    );
    expect(descriptions(harness)).toEqual(['Step 1', 'Step 2']);
  });

  it('keeps a half-finished save pending, so undo and esc still ask', async () => {
    const harness = setup();
    await openEditor(harness);
    const committed = {
      folder: 'checkout-flow',
      revision: 'half-written',
      recording: recordingWith(clicks(2)),
    };
    harness.fake.saveStepsError = Object.assign(
      new Error('script.mjs could not be written'),
      { committed },
    );
    await harness.press(char('d'), char('s'));
    expect(editor(harness).error).toBe('script.mjs could not be written');
    expect(editor(harness).opened).toBe(committed);
    await harness.press(char('u'), named('escape'));
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
    expect(editor(harness).mode).toEqual({ kind: 'confirm-discard' });
    harness.fake.saveStepsError = null;
    await harness.press(char('n'), char('s'));
    expect(harness.fake.savedSteps.at(-1)?.opened).toBe(committed);
  });

  it('goes back at once when nothing changed', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(named('escape'));
    expect(harness.store.getState().screen.kind).toBe('library');
  });

  it('asks before dropping changes and keeps them on n', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(char('d'), named('escape'));
    expect(editor(harness).mode).toEqual({ kind: 'confirm-discard' });
    await harness.press(char('n'));
    expect(editor(harness).mode).toEqual({ kind: 'browse' });
    expect(descriptions(harness)).toEqual(['Step 1', 'Step 2']);
    await harness.press(named('escape'), char('y'));
    expect(harness.store.getState().screen.kind).toBe('library');
    expect(harness.fake.savedSteps).toEqual([]);
  });

  it('applies a pause typed in the field with enter', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(named('down'), char('p'), named('u', { ctrl: true }));
    await harness.press(char('3'), named('return'));
    expect(editor(harness).mode).toEqual({ kind: 'browse' });
    expect(editor(harness).draft.events.map((event) => event.offsetMs)).toEqual(
      [0, 3000, 4000],
    );
  });

  it('closes an open field with esc without asking to discard', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(char('d'), char('p'), named('escape'));
    expect(editor(harness).mode).toEqual({ kind: 'browse' });
    expect(descriptions(harness)).toEqual(['Step 1', 'Step 2']);
  });

  it('keeps a pasted newline from closing the field and running commands', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(named('down'), char('p'), named('u', { ctrl: true }));
    await harness.press(
      named('paste-start'),
      char('3'),
      named('return'),
      char('0'),
      named('paste-end'),
    );
    expect(editor(harness).mode).toMatchObject({ kind: 'edit' });
    await harness.press(named('return'));
    expect(editor(harness).draft.events.map((event) => event.offsetMs)).toEqual(
      [0, 30_000, 31_000],
    );
  });

  it('runs no command from a paste outside a field', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(
      named('paste-start'),
      char('d'),
      char('d'),
      char('s'),
      named('paste-end'),
    );
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
    expect(harness.fake.savedSteps).toEqual([]);
    await harness.press(char('d'));
    expect(descriptions(harness)).toEqual(['Step 1', 'Step 2']);
  });

  it('moves a grabbed step with the arrows and undoes the whole move', async () => {
    const harness = setup();
    await openEditor(harness);
    await harness.press(
      char('m'),
      named('down'),
      named('down'),
      named('return'),
    );
    expect(descriptions(harness)).toEqual(['Step 1', 'Step 2', 'Step 0']);
    await harness.press(char('u'));
    expect(descriptions(harness)).toEqual(['Step 0', 'Step 1', 'Step 2']);
  });

  it('wraps the cookie banner click in an if that the banner shows, and saves it', async () => {
    const harness = setup();
    const accept = { ...clickAt(1000, 'Accept'), target: ACCEPT_TARGET };
    const go = clickAt(2000, 'Continue');
    harness.fake.recording = recordingWith([accept, go]);
    await openEditor(harness);
    await harness.press(char('i'), char('e'), named('backspace'), char('3'));
    await harness.press(named('return'), char('s'));
    const [call] = harness.fake.savedSteps;
    expect(call.steps.events).toEqual([
      {
        kind: 'if',
        offsetMs: 1000,
        pageId: 'page1',
        condition: {
          predicate: {
            kind: 'element',
            target: ACCEPT_TARGET,
            state: 'visible',
          },
          windowMs: 3000,
        },
        then: [accept],
        else: [],
      },
      go,
    ]);
    expect(editor(harness).notice).toBe('Saved.');
    await harness.press(char('u'), char('u'));
    expect(editor(harness).draft.events).toEqual([accept, go]);
  });
});
