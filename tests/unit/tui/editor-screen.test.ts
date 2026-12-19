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
  visibleIf,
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

function editorOf(
  steps: readonly RecordingEvent[],
  changes: readonly (EditorChange | AppAction)[],
): AppState {
  const actions = changes.map((item): AppAction =>
    'type' in item ? item : { type: 'editor', change: item },
  );
  return [
    { type: 'editor-opened', opened: editableWith(steps) } as const,
    ...actions,
  ].reduce<AppState>(appReducer, initialState());
}

function editorState(...changes: (EditorChange | AppAction)[]): AppState {
  return editorOf(STEPS, changes);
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

  it('shows the hints of each mode, undo only once there is something to undo', () => {
    const browse = [
      'a add',
      'e edit',
      'p pause',
      'm move',
      'b bind',
      'i if',
      'l repeat',
      'n inputs',
      'd del',
    ];
    expect(hints(editorState())).toEqual([...browse, 's save', 'esc back']);
    expect(hints(editorState({ kind: 'delete-step' }))).toEqual([
      'a add',
      'e edit',
      'm move',
      'f first',
      'i if',
      'l repeat',
      'n inputs',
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
    expect(hints(editorState({ kind: 'begin-insert-step' }))).toEqual([
      'enter insert',
      'esc cancel',
    ]);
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

  it('masks value-bearing text in an event JSON composer', () => {
    const state = editorState(
      { kind: 'begin-insert-step' },
      {
        type: 'edit-text',
        edit: {
          kind: 'insert',
          text: '{"kind":"fill","value":"hunter2',
        },
      },
    );

    expect(body(state)).toContain('Event JSON:');
    expect(body(state)).not.toContain('hunter2');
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

  describe('conditions', () => {
    // In run order: the goto, the if, Accept, the inner if, Inner, Continue.
    const tree = [
      GOTO,
      visibleIf(1000, [
        clickAt(1500, 'Accept'),
        visibleIf(1600, [clickAt(1700, 'Inner')]),
      ]),
      clickAt(3000, 'Continue'),
    ];
    const openCondition: EditorChange = { kind: 'begin-edit', target: 'value' };

    function treeState(...changes: (EditorChange | AppAction)[]): AppState {
      return editorOf(tree, changes);
    }

    function select(index: number): AppAction {
      return { type: 'move-selection', delta: index };
    }

    function onForm(action: 'next' | 'cycle-forward' | 'add'): EditorChange {
      return { kind: 'edit-condition', action };
    }

    function statusBar(state: AppState, columns: number): string {
      const frame = renderApp(
        { ...state, listRows: listRowsFor(24) },
        { columns, rows: 24 },
        false,
      );
      return frame.at(-1) ?? '';
    }

    it('counts every step of every branch, in run order', () => {
      expect(body(treeState(select(5)))).toContain('6 steps');
      expect(body(treeState(select(5)))).toContain('6/6');
      expect(body(treeState(select(4)))).toMatch(/click .* {4}Inner/u);
    });

    it('offers wrap always, unwrap on an if and the other branch inside one', () => {
      const browse = [
        'a add',
        'e edit',
        'p pause',
        'm move',
        'b bind',
        'i if',
        'l repeat',
        'n inputs',
        'd del',
        's save',
        'esc back',
      ];
      expect(hints(treeState())).toEqual(browse);
      expect(hints(treeState(select(1)))).toContain('x unwrap');
      expect(hints(treeState(select(1)))).not.toContain('o other');
      expect(hints(treeState(select(2)))).toContain('o other');
      expect(hints(treeState(select(2)))).not.toContain('x unwrap');
      const both = hints(treeState(select(3)));
      expect(both).toEqual(
        expect.arrayContaining(['i if', 'x unwrap', 'o other', 'esc back']),
      );
      expect(both).not.toContain('↑↓ select');
      for (const index of [0, 1, 2, 3]) {
        expect(statusBar(treeState(select(index)), 80)).toContain('esc back');
      }
    });

    it('opens the condition of an if as a form with its hints', () => {
      const state = treeState(select(1), openCondition);
      expect(hints(state)).toEqual([
        '↑↓ field',
        '←→ change',
        'ctrl+n add',
        'ctrl+r remove',
        'enter apply',
        'esc cancel',
      ]);
      const text = body(state);
      expect(text).toContain('❯ Window (s): 5');
      expect(text).toContain('  Check: element');
      expect(text).toContain('  Negate: no');
      expect(text).toContain('  Target: button "Accept"');
      expect(text).toContain('  State: visible');
      expect(statusBar(state, 80)).toContain('esc cancel');
    });

    it('shows the focused choice and numbers the checks of a group', () => {
      const one = treeState(
        select(1),
        openCondition,
        onForm('next'),
        onForm('cycle-forward'),
      );
      expect(body(one)).toContain('❯ Check: ‹ text ›');
      expect(body(one)).toContain('  Read: text');
      const two = treeState(select(1), openCondition, onForm('add'));
      expect(body(two)).toContain('  Join: all of these');
      expect(body(two)).toContain('  1. Check: element');
      expect(body(two)).toContain('❯ 2. Check: ‹ element ›');
    });

    it('keeps the caret and the last typed characters in view in a narrow terminal', () => {
      const typed = `${'a'.repeat(59)}END`;
      const state = treeState(
        select(1),
        openCondition,
        onForm('next'),
        onForm('cycle-forward'),
        ...Array.from({ length: 5 }, () => onForm('next')),
        { type: 'edit-text', edit: { kind: 'insert', text: typed } },
      );
      const frame = renderApp(
        { ...state, listRows: listRowsFor(24) },
        { columns: 40, rows: 24 },
        false,
      );
      const line = frame.find((row) => row.includes('Value:')) ?? '';
      expect(line).toContain('END');
    });

    it('asks before deleting an if together with the steps inside it', () => {
      const state = treeState(select(1), { kind: 'delete-step' });
      expect(body(state)).toContain(
        'Delete step 2 and the 3 steps inside it? [y/N]',
      );
      expect(hints(state)).toEqual(['y delete', 'n keep']);
    });

    it('masks a password typed inside a branch, listed or edited', () => {
      const secret = [visibleIf(0, [passwordFill(500, SECRET)])];
      const listed = editorOf(secret, [select(1)]);
      const edited = editorOf(secret, [
        select(1),
        { kind: 'begin-edit', target: 'value' },
        { type: 'edit-text', edit: { kind: 'insert', text: SECRET } },
      ]);
      expect(body(listed)).toContain('••••••••');
      for (const state of [listed, edited]) {
        expect(body(state)).not.toContain(SECRET);
      }
      expect(body(edited)).toContain('Password: ');
    });

    it('fits every size while a condition is open or a delete is asked', () => {
      const states = [
        treeState(select(1), openCondition, onForm('add'), onForm('add')),
        treeState(select(1), { kind: 'delete-step' }),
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
        }
      }
    });
  });
});
