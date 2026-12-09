import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type {
  AppAction,
  EditorChange,
} from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { listRowsFor } from '../../../src/tui/domain/viewport.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { renderEditorScreen } from '../../../src/tui/render/screens/editor-screen.ts';
import { plainContext } from '../../support/render-context.ts';
import {
  clickAt,
  passwordFill,
  editableWith,
} from '../../support/tui-fixtures.ts';

const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: 'https://shop.test/',
};
const SECRET = 'hunter2';
const STEPS: readonly RecordingEvent[] = [
  GOTO,
  clickAt(1000, 'Sign in'),
  passwordFill(2500, SECRET),
  ...Array.from({ length: 20 }, (_, index) =>
    clickAt(3000 + index * 100, `Item ${String(index)}`),
  ),
];
const SIZES = [
  [40, 10],
  [60, 15],
  [80, 24],
  [120, 30],
  [200, 40],
] as const;

function editorState(...changes: (EditorChange | AppAction)[]): AppState {
  const actions = changes.map((item): AppAction =>
    'type' in item ? item : { type: 'editor', change: item },
  );
  return [
    { type: 'editor-opened', opened: editableWith(STEPS) } as const,
    ...actions,
  ].reduce<AppState>(appReducer, initialState());
}

function body(state: AppState, width = 76, height = 21): string {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return renderEditorScreen(
    state.screen,
    plainContext({ width, height }),
  ).body.join('\n');
}

function hints(state: AppState): string[] {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return renderEditorScreen(state.screen, plainContext()).hints.map(
    (hint) => `${hint.key} ${hint.label}`,
  );
}

const SELECT_PASSWORD: AppAction = { type: 'move-selection', delta: 2 };
const TYPE_ABC: AppAction = {
  type: 'edit-text',
  edit: { kind: 'insert', text: 'abc' },
};

describe('src/tui/render/screens/editor-screen.ts', () => {
  it('names the recording and sums up its steps', () => {
    const state = editorState();
    if (state.screen.kind !== 'editor') throw new Error('not the editor');
    const view = renderEditorScreen(state.screen, plainContext());
    expect(view.title).toBe('Edit · Checkout flow');
    expect(view.body[0]).toMatch(/^23 steps · 1:00 +1\/23$/u);
  });

  it('says when the draft has unsaved changes', () => {
    expect(body(editorState({ kind: 'delete-step' }))).toContain(
      '22 steps · 1:00 · unsaved changes',
    );
  });

  it('lists the steps and describes the selected one', () => {
    const text = body(editorState({ type: 'move-selection', delta: 1 }));
    expect(text).toContain('❯  2 +00:01.000 click');
    expect(text).toContain('Sign in');
    expect(text).toContain('Step 2 · tab 1 · at +00:01.000 · 1 s after step 1');
  });

  it('shows the hints of each mode', () => {
    expect(hints(editorState())).toEqual([
      '↑↓ select',
      'e edit',
      'p pause',
      'm move',
      'd del',
      'u undo',
      's save',
      'esc back',
    ]);
    expect(hints(editorState({ kind: 'toggle-move' }))).toEqual([
      '↑↓ move',
      'enter drop',
    ]);
    expect(hints(editorState({ kind: 'begin-edit', target: 'pause' }))).toEqual(
      ['enter apply', 'esc cancel'],
    );
    expect(hints(editorState({ kind: 'request-discard' }))).toEqual([
      'y discard',
      'n keep',
    ]);
  });

  it('shows the grabbed step and the move help', () => {
    const text = body(editorState({ kind: 'toggle-move' }));
    expect(text).toContain('↕  1 +00:00.000 goto');
    expect(text).toContain('Moving step 1: ↑↓ to move it, enter to drop it.');
  });

  it('shows the open field with its value and the reason it was refused', () => {
    const editing = editorState({ kind: 'begin-edit', target: 'value' });
    expect(body(editing)).toContain('URL: https://shop.test/');
    const refused = editorState(
      { kind: 'begin-edit', target: 'value' },
      { type: 'edit-text', edit: { kind: 'clear-line' } },
      { kind: 'apply-edit' },
    );
    expect(body(refused)).toContain('✖ Type an http or https URL.');
  });

  it('names the pause field in seconds', () => {
    expect(
      body(editorState({ kind: 'begin-edit', target: 'pause' })),
    ).toContain('Pause (s): 0');
  });

  it('masks a new password as it is typed', () => {
    const text = body(
      editorState(
        SELECT_PASSWORD,
        { kind: 'begin-edit', target: 'value' },
        TYPE_ABC,
      ),
    );
    expect(text).toContain('Password: •••');
    expect(text).not.toContain('abc');
  });

  it('asks before discarding and shows notices and failures', () => {
    expect(body(editorState({ kind: 'request-discard' }))).toContain(
      'Discard unsaved changes? [y/N]',
    );
    expect(body(editorState({ kind: 'undo' }))).toContain('Nothing to undo.');
    expect(
      body(editorState({ kind: 'failed', message: 'Disk full.' })),
    ).toContain('✖ Disk full.');
  });

  it('says so when every step was deleted', () => {
    const emptied = [
      { type: 'editor-opened', opened: editableWith([GOTO]) },
      { type: 'editor', change: { kind: 'delete-step' } },
    ] as const satisfies readonly AppAction[];
    const state = emptied.reduce<AppState>(appReducer, initialState());
    expect(body(state)).toContain(
      'No steps left: press u to undo or esc to leave.',
    );
  });

  it('offers no undo for a recording that opened without steps', () => {
    const state = appReducer(initialState(), {
      type: 'editor-opened',
      opened: editableWith([]),
    });
    expect(body(state)).toContain('No steps: press esc to leave.');
    expect(body(state)).not.toContain('undo');
  });

  it('never shows the password, at any size and in any mode', () => {
    const states = [
      editorState(SELECT_PASSWORD),
      editorState(SELECT_PASSWORD, { kind: 'toggle-move' }),
      editorState(SELECT_PASSWORD, { kind: 'begin-edit', target: 'value' }),
      editorState(SELECT_PASSWORD, { kind: 'begin-edit', target: 'pause' }),
      editorState(SELECT_PASSWORD, { kind: 'request-discard' }),
    ];
    for (const [columns, rows] of SIZES) {
      for (const state of states) {
        const frame = renderApp(
          { ...state, listRows: listRowsFor(rows) },
          { columns, rows },
          false,
        ).join('\n');
        expect(frame).not.toContain(SECRET);
      }
    }
  });

  it('fits every size with the selected row, the status and the hints', () => {
    const states = [
      editorState({ type: 'move-selection', delta: 22 }),
      editorState({ kind: 'begin-edit', target: 'value' }),
      editorState({ kind: 'failed', message: 'x'.repeat(300) }),
      editorState({ kind: 'request-discard' }),
    ];
    for (const [columns, rows] of SIZES) {
      for (const state of states) {
        const frame = renderApp(
          { ...state, listRows: listRowsFor(rows) },
          { columns, rows },
          false,
        );
        expect(frame).toHaveLength(rows);
        for (const line of frame) expect(cellWidth(line)).toBe(columns);
        expect(frame.some((line) => line.includes('❯'))).toBe(true);
        expect(frame.at(-1)).toMatch(/\S/u);
      }
    }
    const asking = renderApp(
      { ...editorState({ kind: 'request-discard' }), listRows: 5 },
      { columns: 40, rows: 10 },
      false,
    ).join('\n');
    expect(asking).toContain('Discard unsaved changes? [y/N]');
  });
});
