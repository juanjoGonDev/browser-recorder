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
import type {
  AppState,
  EditorScreen,
} from '../../../src/tui/domain/app-state.ts';
import { keymap } from '../../../src/tui/domain/keymap.ts';
import { renderEditorScreen } from '../../../src/tui/render/screens/editor-screen.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { plainContext } from '../../support/render-context.ts';
import { char } from '../../support/keys.ts';
import {
  ACCEPT_TARGET,
  clickAt,
  editableWith,
} from '../../support/tui-fixtures.ts';
import { pickFirst, repeatUntil } from '../../support/workflow-steps.ts';

function open(events: readonly RecordingEvent[]): AppState {
  return appReducer(initialState(), {
    type: 'editor-opened',
    opened: editableWith(events),
  });
}

function screenOf(state: AppState): EditorScreen {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return state.screen;
}

function run(
  state: AppState,
  ...steps: (EditorChange | AppAction)[]
): AppState {
  return steps.reduce<AppState>(
    (current, step) =>
      appReducer(
        current,
        'type' in step ? step : { type: 'editor', change: step },
      ),
    state,
  );
}

const SIMPLE_UNTIL = {
  predicate: { kind: 'element', target: ACCEPT_TARGET, state: 'visible' },
  windowMs: 5000,
} as const;

function simpleRepeat(): RecordingEvent {
  return repeatUntil(0, [clickAt(1)], { until: SIMPLE_UNTIL });
}

const SELECT = (delta: number): AppAction => ({
  type: 'move-selection',
  delta,
});
const TYPE = (text: string): AppAction => ({
  type: 'edit-text',
  edit: { kind: 'insert', text },
});

describe('src/tui/domain/reduce-editor.ts pick-first and repeat', () => {
  it('turns the selected click into a pick-first with one undo step', () => {
    const state = run(open([clickAt(0, 'Slot'), clickAt(900, 'Next')]), {
      kind: 'workflow-step',
      action: 'pick',
    });
    expect(screenOf(state).draft.events[0]?.kind).toBe('pick-first');
    expect(screenOf(state).history).toHaveLength(1);
  });

  it('says why a pick or a repeat is refused', () => {
    const none = run(open([clickAt(0)]), {
      kind: 'workflow-step',
      action: 'repeat',
    });
    expect(screenOf(none).error).toMatch(/later step/u);
    expect(screenOf(none).history).toHaveLength(0);
    const pick = run(open([pickFirst(0)]), {
      kind: 'workflow-step',
      action: 'pick',
    });
    expect(screenOf(pick).error).toBe(
      'Only a click or a fill can pick the first match.',
    );
  });

  it('wraps a step in a repeat and unwraps it again', () => {
    const wrapped = run(open([clickAt(0, 'Next'), clickAt(900, 'Slot')]), {
      kind: 'workflow-step',
      action: 'repeat',
    });
    expect(screenOf(wrapped).draft.events[0]?.kind).toBe('repeat');
    const open2 = run(wrapped, { kind: 'branch-step', action: 'unwrap' });
    expect(screenOf(open2).draft.events.map((event) => event.kind)).toEqual([
      'click',
      'click',
    ]);
  });

  it('asks before deleting a repeat that holds steps', () => {
    const state = run(
      open([repeatUntil(0, [clickAt(1), clickAt(2)]), clickAt(10)]),
      { kind: 'delete-step' },
    );
    expect(screenOf(state).mode).toEqual({ kind: 'confirm-delete', count: 2 });
    const done = run(state, { kind: 'confirm-delete', isYes: true });
    expect(screenOf(done).draft.events).toHaveLength(1);
  });

  it('opens the form of a pick-first and applies a changed window', () => {
    const state = run(
      open([pickFirst(0, { where: { kind: 'element', state: 'enabled' } })]),
      {
        kind: 'begin-edit',
        target: 'value',
      },
    );
    expect(screenOf(state).mode.kind).toBe('pick-form');
    const done = run(state, SELECT(0), { kind: 'apply-edit' });
    expect(screenOf(done).mode.kind).toBe('browse');
    expect(screenOf(done).history).toHaveLength(0);
    const rows = screenOf(state).mode;
    expect(rows.kind === 'pick-form' ? rows.form.values['window'] : '').toBe(
      '5',
    );
  });

  it('moves between the rows of the pick form and cycles a choice', () => {
    const opened = run(
      open([pickFirst(0, { where: { kind: 'element', state: 'enabled' } })]),
      { kind: 'begin-edit', target: 'value' },
    );
    const second = run(opened, { kind: 'edit-condition', action: 'next' });
    const first = run(second, { kind: 'edit-condition', action: 'previous' });
    const cycled = run(first, {
      kind: 'edit-condition',
      action: 'cycle-forward',
    });
    const valueOf = (state: AppState, id: string): string | undefined => {
      const { mode } = screenOf(state);
      return mode.kind === 'pick-form' ? mode.form.values[id] : undefined;
    };
    expect(screenOf(second).mode).toMatchObject({ form: { focus: 1 } });
    expect(screenOf(first).mode).toMatchObject({ form: { focus: 0 } });
    expect(valueOf(cycled, 'locator')).toBe('role');
  });

  it('refuses to edit a pick-first whose check is a group', () => {
    const state = run(open([pickFirst(0)]), {
      kind: 'begin-edit',
      target: 'value',
    });
    expect(screenOf(state).mode.kind).toBe('browse');
    expect(screenOf(state).error).toMatch(/combines several/u);
  });

  it('edits the iterations and exhaustion of a repeat above its clauses', () => {
    let state = run(open([simpleRepeat(), clickAt(10)]), {
      kind: 'begin-edit',
      target: 'value',
    });
    state = run(
      state,
      { kind: 'edit-condition', action: 'next' },
      { kind: 'edit-condition', action: 'next' },
    );
    state = run(state, { kind: 'edit-condition', action: 'cycle-forward' });
    state = run(state, { kind: 'edit-condition', action: 'previous' });
    state = run(
      state,
      { type: 'edit-text', edit: { kind: 'backspace' } },
      { type: 'edit-text', edit: { kind: 'backspace' } },
      TYPE('7'),
    );
    const done = run(state, { kind: 'apply-edit' });
    expect(screenOf(done).draft.events[0]).toMatchObject({
      kind: 'repeat',
      maxIterations: 7,
      ifExhausted: 'continue',
    });
  });

  it('keeps the form open when the iterations are not a whole number', () => {
    let state = run(open([simpleRepeat(), clickAt(10)]), {
      kind: 'begin-edit',
      target: 'value',
    });
    state = run(state, { kind: 'edit-condition', action: 'next' }, TYPE('x'));
    const refused = run(state, { kind: 'apply-edit' });
    expect(screenOf(refused).mode.kind).toBe('condition');
    expect(screenOf(refused).error).toMatch(/^Iterations: /u);
  });

  it('moves a step into a repeat body and refuses one that cannot go', () => {
    const dialog: RecordingEvent = {
      kind: 'dialog',
      offsetMs: 0,
      pageId: 'page1',
      dialogType: 'alert',
      message: 'Hi',
      defaultValue: '',
      ordinal: 1,
      action: 'accept',
      promptText: null,
    };
    const refused = run(
      open([dialog, repeatUntil(10, [clickAt(20)])]),
      { kind: 'toggle-move' },
      { kind: 'move-step', delta: 1 },
    );
    expect(screenOf(refused).error).toBe('A dialog cannot go inside a repeat.');
    const moved = run(
      open([clickAt(0, 'A'), repeatUntil(10, [clickAt(20)])]),
      { kind: 'toggle-move' },
      { kind: 'move-step', delta: 1 },
    );
    expect(screenOf(moved).error).toBeNull();
    expect(screenOf(moved).draft.events).toHaveLength(1);
  });

  it('maps f and l while browsing', () => {
    const state = open([clickAt(0)]);
    expect(keymap(state, char('f'))).toEqual({
      kind: 'workflow-step',
      action: 'pick',
    });
    expect(keymap(state, char('l'))).toEqual({
      kind: 'workflow-step',
      action: 'repeat',
    });
  });

  it('indents the body of a repeat and fits the browse hints in 80 columns', () => {
    const state = open([repeatUntil(0, [clickAt(1, 'Next')]), clickAt(10)]);
    const view = renderEditorScreen(
      screenOf(state),
      plainContext({ width: 76, height: 21 }),
    );
    expect(view.body.join('\n')).toMatch(/\n {2}.*click/u);
    for (const select of [0, 1, 2]) {
      const hinted = renderEditorScreen(
        screenOf(run(state, SELECT(select))),
        plainContext(),
      ).hints;
      const text = hinted.map((hint) => `${hint.key} ${hint.label}`).join(' ');
      expect(cellWidth(text), text).toBeLessThanOrEqual(79);
    }
  });
});
