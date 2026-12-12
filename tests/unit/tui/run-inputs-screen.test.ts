import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { cellWidth, stripAnsi } from '../../../src/tui/render/layout.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';

const INPUTS: readonly InputDeclaration[] = [
  {
    name: 'from',
    type: 'date',
    isRequired: false,
    description: 'First day of the stay',
    default: { kind: 'relative', days: 1 },
  },
  { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
  { name: 'vip', type: 'boolean', isRequired: false, default: false },
];

function promptAfter(...actions: AppAction[]): AppState {
  const opened: AppAction = {
    type: 'run-inputs-opened',
    name: 'Booking',
    slug: 'booking',
    timing: RECORDED_TIMING,
    today: '2027-01-15',
    inputs: INPUTS,
  };
  return [opened, ...actions].reduce(appReducer, initialState());
}

function frame(state: AppState, columns = 80, rows = 24): string {
  return renderApp(state, { columns, rows }, false).join('\n');
}

describe('src/tui/render/screens/run-inputs-screen.ts', () => {
  it('lists every input with its type, value and the focused hint', () => {
    const text = frame(promptAfter());
    expect(text).toContain('Replay · Booking');
    expect(text).toContain('from (date)');
    expect(text).toContain('+1');
    expect(text).toContain('pin (string)');
    expect(text).toContain('vip (boolean)');
    expect(text).toContain('First day of the stay');
    expect(text).toContain('default +1 (2027-01-16)');
  });

  it('masks a sensitive value and never prints it', () => {
    const typed = promptAfter(
      { type: 'switch-field' },
      ...Array.from('hunter2', (character): AppAction => ({
        type: 'edit-text',
        edit: { kind: 'insert', text: character },
      })),
    );
    const text = frame(typed);
    expect(text).not.toContain('hunter2');
    expect(text).toContain('•••••••');
  });

  it('shows a choice between arrows and the refusal in the frame', () => {
    const state = promptAfter(
      { type: 'move-selection', delta: 2 },
      {
        type: 'run-inputs-invalid',
        name: 'pin',
        message: 'Input "pin" is required.',
      },
    );
    const text = frame(state);
    expect(text).toContain('Input "pin" is required.');
    const moved = promptAfter({ type: 'move-selection', delta: 2 });
    expect(frame(moved)).toContain('‹ false ›');
  });

  it.each([
    [40, 10],
    [60, 15],
    [80, 24],
    [200, 40],
  ])('fits a %i by %i terminal exactly', (columns, rows) => {
    const state = promptAfter({
      type: 'run-inputs-invalid',
      name: 'from',
      message:
        'Input "from" must be a day written yyyy-MM-dd, today, +N or -N.',
    });
    const lines = renderApp(state, { columns, rows }, false);
    expect(lines).toHaveLength(rows);
    for (const line of lines) expect(cellWidth(stripAnsi(line))).toBe(columns);
  });
});
