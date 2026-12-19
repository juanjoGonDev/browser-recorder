import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  RunInputsScreen,
} from '../../../src/tui/domain/app-state.ts';
import {
  runInputRows,
  sessionTexts,
} from '../../../src/tui/domain/reduce-run-inputs.ts';

const INPUTS: readonly InputDeclaration[] = [
  {
    name: 'from',
    type: 'date',
    isRequired: false,
    default: { kind: 'relative', days: 1 },
  },
  { name: 'people', type: 'number', isRequired: false, default: 1, max: 8 },
  { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
  { name: 'vip', type: 'boolean', isRequired: false, default: false },
];

const OPEN: AppAction = {
  type: 'run-inputs-opened',
  name: 'Booking',
  slug: 'booking',
  timing: RECORDED_TIMING,
  today: '2027-01-15',
  inputs: INPUTS,
};

function run(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function prompt(state: AppState): RunInputsScreen {
  if (state.screen.kind !== 'run-inputs') throw new Error('not the prompt');
  return state.screen;
}

function typed(text: string): AppAction[] {
  return Array.from(text, (character) => ({
    type: 'edit-text',
    edit: { kind: 'insert', text: character },
  }));
}

describe('src/tui/domain/reduce-run-inputs.ts', () => {
  it('prefills the defaults as written and keeps a sensitive input empty', () => {
    const { form } = prompt(run(initialState(), OPEN));
    expect(form.values).toEqual({
      from: '+1',
      people: '1',
      pin: '',
      vip: 'false',
    });
    expect(form.focus).toBe(0);
  });

  it('shows the resolved day beside a date default and the bounds', () => {
    const screen = prompt(run(initialState(), OPEN));
    const rows = runInputRows(screen.inputs, screen.today)(screen.form.values);
    expect(rows.map((row) => row.kind)).toEqual([
      'text',
      'text',
      'secret',
      'choice',
    ]);
    expect(rows[0]?.hint).toBe('default +1 (2027-01-16)');
    expect(rows[1]?.hint).toBe('default 1 · max 8');
    expect(rows[3]?.options).toEqual(['true', 'false']);
  });

  it('types into a field, moves between fields and cycles a boolean', () => {
    const opened = run(initialState(), OPEN);
    const edited = run(
      opened,
      { type: 'edit-text', edit: { kind: 'clear-line' } },
      ...typed('+3'),
      { type: 'switch-field' },
      { type: 'move-selection', delta: 2 },
      { type: 'cycle-option', delta: 1 },
    );
    const screen = prompt(edited);
    expect(screen.form.values['from']).toBe('+3');
    expect(screen.form.values['vip']).toBe('true');
    expect(screen.form.focus).toBe(3);
  });

  it('moves the cursor to the invalid input with its message', () => {
    const invalid = run(initialState(), OPEN, {
      type: 'run-inputs-invalid',
      name: 'people',
      message: 'Input "people" must be at most 8.',
    });
    expect(prompt(invalid)).toMatchObject({
      error: 'Input "people" must be at most 8.',
      form: { focus: 1 },
    });
    const typedAgain = run(invalid, ...typed('9'));
    expect(prompt(typedAgain).error).toBeNull();
  });

  it('remembers what was typed for the session, never a sensitive value', () => {
    const edited = run(
      initialState(),
      OPEN,
      { type: 'switch-field' },
      { type: 'edit-text', edit: { kind: 'clear-line' } },
      ...typed('4'),
      { type: 'switch-field' },
      ...typed('1234'),
      { type: 'run-inputs-remembered' },
    );
    expect(sessionTexts(edited, 'booking')).toEqual({
      from: '+1',
      people: '4',
      vip: 'false',
    });
    const reopened = prompt(run(edited, OPEN));
    expect(reopened.form.values).toMatchObject({ people: '4', pin: '' });
  });

  it('drops a late invalid answer once the prompt was left', () => {
    const left = run(initialState(), OPEN, {
      type: 'navigate',
      target: 'library',
    });
    const late = run(left, {
      type: 'run-inputs-invalid',
      name: 'people',
      message: 'late',
    });
    expect(late.screen.kind).toBe('library');
  });
});
