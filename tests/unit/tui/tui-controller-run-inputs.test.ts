import { describe, expect, it } from 'vitest';

import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import { createAppStore } from '../../../src/tui/application/app-store.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { RunInputsScreen } from '../../../src/tui/domain/app-state.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import {
  clicks,
  recordingWith,
  validEntry,
} from '../../support/tui-fixtures.ts';

const INPUTS: readonly InputDeclaration[] = [
  {
    name: 'from',
    type: 'date',
    isRequired: false,
    default: { kind: 'relative', days: 1 },
  },
  {
    name: 'people',
    type: 'number',
    isRequired: false,
    default: 1,
    max: 8,
    isInteger: true,
  },
  { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
];
const CLEAR = named('u', { ctrl: true });

function setup(inputs: readonly InputDeclaration[] = INPUTS) {
  const fake = createFakeServices();
  fake.entries = [validEntry('booking', 'Booking')];
  fake.recording = { ...recordingWith(clicks(2)), inputs };
  const store = createAppStore();
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  async function type(text: string): Promise<void> {
    for (const character of text) await press(char(character));
  }
  return { fake, store, controller, press, type };
}

type Harness = ReturnType<typeof setup>;

async function inLibrary(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(named('down'), named('return'));
}

function prompt(harness: Harness): RunInputsScreen {
  const { screen } = harness.store.getState();
  if (screen.kind !== 'run-inputs') throw new Error(`on ${screen.kind}`);
  return screen;
}

/** Types the required pin, the third field, from the field `from` rows above. */
async function fillPin(harness: Harness, from = 0): Promise<void> {
  const downs = Array.from({ length: 2 - from }, () => named('down'));
  await harness.press(...downs);
  await harness.type('1234');
}

describe('src/tui/application/replay-flow.ts run inputs', () => {
  it('asks for the inputs before replaying a recording that declares some', async () => {
    const harness = setup();
    await inLibrary(harness);
    await harness.press(char('p'));
    expect(prompt(harness).form.values).toEqual({
      from: '+1',
      people: '1',
      pin: '',
    });
    expect(harness.fake.replayed).toEqual([]);
  });

  it('starts the replay with the resolved values on enter', async () => {
    const harness = setup();
    await inLibrary(harness);
    await harness.press(char('p'));
    await fillPin(harness);
    await harness.press(named('return'));
    expect(harness.fake.replayInputs).toEqual([
      {
        values: { from: '2027-01-16', people: 1, pin: '1234' },
        today: '2027-01-15',
      },
    ]);
    expect(harness.store.getState().screen.kind).toBe('replay');
  });

  it('stays on the first invalid field with its message and starts nothing', async () => {
    const harness = setup();
    await inLibrary(harness);
    await harness.press(char('p'), named('down'), CLEAR);
    await harness.type('9');
    await fillPin(harness, 1);
    await harness.press(named('return'));
    expect(harness.fake.replayed).toEqual([]);
    expect(prompt(harness).form.focus).toBe(1);
    expect(prompt(harness).error).toBe('Input "people" must be at most 8.');
  });

  it('asks for a required input that was left empty', async () => {
    const harness = setup();
    await inLibrary(harness);
    await harness.press(char('p'), named('return'));
    expect(prompt(harness)).toMatchObject({
      form: { focus: 2 },
      error: 'Input "pin" is required.',
    });
  });

  it('goes back to the Library on escape without replaying', async () => {
    const harness = setup();
    await inLibrary(harness);
    await harness.press(char('p'), named('escape'));
    expect(harness.store.getState().screen.kind).toBe('library');
    expect(harness.fake.replayed).toEqual([]);
  });

  it('replays a recording without inputs at once, as before', async () => {
    const harness = setup([]);
    await inLibrary(harness);
    await harness.press(char('p'));
    expect(harness.store.getState().screen.kind).toBe('replay');
    expect(harness.fake.replayInputs).toEqual([undefined]);
  });

  it('remembers what was typed for the session but never a sensitive value', async () => {
    const harness = setup();
    await inLibrary(harness);
    await harness.press(char('p'), named('down'), CLEAR);
    await harness.type('3');
    await fillPin(harness, 1);
    await harness.press(named('return'));
    expect(harness.store.getState().sessionInputs).toEqual({
      booking: { from: '+1', people: '3' },
    });
  });

  it('shows why a replay could not start on the prompt', async () => {
    const harness = setup();
    harness.fake.replayError = new Error('The profile is in use.');
    await inLibrary(harness);
    await harness.press(char('p'));
    await fillPin(harness);
    await harness.press(named('return'));
    expect(prompt(harness).error).toBe('The profile is in use.');
  });
});
