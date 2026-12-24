import { describe, expect, it } from 'vitest';

import { parseRecording } from '../../../src/script-library/domain/parse-recording.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { createAppStore } from '../../../src/tui/application/app-store.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { EditorScreen } from '../../../src/tui/domain/app-state.ts';
import { resultFormOf } from '../../../src/tui/domain/result-form-values.ts';
import {
  buildResult,
  resultRows,
} from '../../../src/tui/domain/result-form.ts';
import { renderEditorScreen } from '../../../src/tui/render/screens/editor-screen.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { plainContext } from '../../support/render-context.ts';
import { assertStep, extractStep } from '../../support/result-steps.ts';
import {
  clicks,
  recordingWith,
  validEntry,
} from '../../support/tui-fixtures.ts';

function loaderVerdict(recording: Recording): string | null {
  try {
    parseRecording(recording);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

type Preview = (signal: AbortSignal) => Promise<string>;

/** Runs until it is cancelled, then settles the way the real one does. */
function endless(signals: AbortSignal[]): Preview {
  return (signal) =>
    new Promise((_resolve, reject) => {
      signals.push(signal);
      signal.addEventListener('abort', () => {
        reject(new Error('Preview cancelled.'));
      });
    });
}

async function openEditor(
  events: Recording['events'] = clicks(2),
  preview: Preview = () => Promise.resolve('price  ok 12.5 EUR'),
) {
  const fake = createFakeServices();
  fake.entries = [validEntry('checkout-flow', 'Checkout flow')];
  fake.recording = recordingWith(events);
  const previews: number[] = [];
  const services = {
    ...fake.services,
    library: { ...fake.services.library, check: loaderVerdict },
    replay: {
      ...fake.services.replay,
      preview: (_recording: Recording, index: number, signal: AbortSignal) => {
        previews.push(index);
        return preview(signal);
      },
    },
  };
  const store = createAppStore();
  const controller = createTuiController({
    services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  const press = async (...keys: KeyPress[]): Promise<void> => {
    for (const key of keys) await controller.handleKey(key);
  };
  await controller.start();
  await press(named('down'), named('return'), char('e'));
  const editor = (): EditorScreen => {
    const { screen } = store.getState();
    if (screen.kind !== 'editor') throw new Error(screen.kind);
    return screen;
  };
  const isQuitting = () => store.getState().isQuitting;
  return { press, editor, previews, isQuitting, controller };
}

const times = (count: number, key: KeyPress): KeyPress[] =>
  Array.from({ length: count }, () => key);

/** From the kind row: name, then the selector, then a money transform. */
const PRICE_KEYS: KeyPress[] = [
  named('down'),
  ...Array.from('price', char),
  ...times(2, named('down')),
  ...Array.from('#total', char),
  ...times(3, named('down')),
  ...times(7, named('right')),
  named('return'),
];

describe('src/tui/domain/result-form.ts', () => {
  it('adds a money extract after the selected step with one undo', async () => {
    const { press, editor } = await openEditor();

    await press(char('r'), ...PRICE_KEYS);

    expect(editor().error).toBeNull();
    expect(editor().draft.events[1]).toMatchObject({
      kind: 'extract',
      name: 'price',
      type: 'money',
      transforms: [{ kind: 'money', decimal: ',', group: '.' }],
      target: { locator: { kind: 'css', selector: '#total' } },
      isRequired: true,
    });
    await press(char('u'));
    expect(editor().draft.events).toHaveLength(2);
  });

  it('shows the loader refusal of a repeated name and keeps the draft', async () => {
    const { press, editor } = await openEditor([extractStep(0)]);

    await press(char('r'), ...PRICE_KEYS);

    expect(editor().error).toMatch(/price repeats/u);
    expect(editor().mode.kind).toBe('result-form');
    expect(editor().draft.events).toHaveLength(1);
  });

  it('adds an assert by choosing the other kind', async () => {
    const { press, editor } = await openEditor();

    await press(
      char('r'),
      named('right'),
      named('down'),
      ...Array.from('ready', char),
      ...times(2, named('down')),
      ...Array.from('#buy', char),
      named('return'),
    );

    expect(editor().draft.events[1]).toMatchObject({
      kind: 'assert',
      name: 'ready',
      condition: { predicate: { kind: 'element', state: 'visible' } },
      onFalse: 'continue',
    });
  });

  it('edits a result step with e and rebuilds it unchanged', async () => {
    for (const step of [
      extractStep(0, {
        type: 'money',
        transforms: [{ kind: 'money', decimal: '.', group: ',' }],
        multiple: { maxItems: 3 },
      }),
      extractStep(0, { source: { kind: 'count' }, type: 'number' }),
      assertStep(0, { onFalse: 'stop' }),
    ]) {
      const form = resultFormOf(step);
      expect(buildResult(form.values, step)).toStrictEqual({
        isValid: true,
        value: step,
      });
    }
    const { press, editor } = await openEditor([extractStep(0)]);
    await press(char('e'));
    expect(editor().mode.kind).toBe('result-form');
  });

  it('keeps a condition the form cannot show', () => {
    const step = assertStep(0, {
      condition: {
        windowMs: 1000,
        predicate: {
          kind: 'result',
          name: 'price',
          comparison: '<',
          value: { kind: 'literal', number: 5 },
        },
      },
    });
    const form = resultFormOf(step);

    expect(resultRows(false)(form.values).map((row) => row.id)).not.toContain(
      'state',
    );
    expect(buildResult(form.values, step)).toMatchObject({ value: step });
  });

  it('asks for a first step before adding a result to an empty draft', async () => {
    const { press, editor } = await openEditor([]);

    await press(char('r'));

    expect(editor().mode.kind).toBe('browse');
    expect(editor().error).toMatch(/step to add it after/u);
  });

  it('previews the selected result and shows the masked value', async () => {
    const { press, editor, previews } = await openEditor([extractStep(0)]);

    await press(char('v'));

    expect(previews).toStrictEqual([0]);
    expect(editor().notice).toBe('price  ok 12.5 EUR');
  });

  it('cancels a running preview on esc and stays on the editor', async () => {
    const signals: AbortSignal[] = [];
    const { controller, press, editor } = await openEditor(
      [extractStep(0)],
      endless(signals),
    );

    const running = controller.handleKey(char('v'));
    await press(named('escape'));
    await running;

    expect(signals[0]?.aborted).toBe(true);
    expect(editor().notice).toBe('Preview cancelled.');
  });

  it('cancels and awaits a running preview when it quits', async () => {
    const signals: AbortSignal[] = [];
    const { controller, press, isQuitting } = await openEditor(
      [extractStep(0)],
      endless(signals),
    );

    const running = controller.handleKey(char('v'));
    await press(named('c', { ctrl: true }));
    await running;

    expect(signals[0]?.aborted).toBe(true);
    expect(isQuitting()).toBe(true);
  });

  it('says a preview reruns the earlier steps before it is run', async () => {
    const { editor } = await openEditor([extractStep(0)]);

    const view = renderEditorScreen(editor(), plainContext());

    expect(view.body.join('\n')).toContain('side effects');
  });

  it('lists the declared results on the editor screen', async () => {
    const { editor } = await openEditor([extractStep(0), assertStep(1)]);

    const view = renderEditorScreen(editor(), plainContext());

    expect(view.body.join('\n')).toContain(
      'Results: price (string), isAvailable (boolean)',
    );
  });
});
