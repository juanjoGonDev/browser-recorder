import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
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
import { isDirty } from '../../../src/tui/domain/reduce-editor.ts';
import type { ConditionAction } from '../../../src/tui/domain/intent.ts';
import { clickAt, editableWith } from '../../support/tui-fixtures.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};

const DATE_FILL: RecordingEvent = {
  kind: 'fill',
  offsetMs: 100,
  pageId: 'page1',
  target: {
    locator: { kind: 'label', text: 'Date' },
    nth: null,
    framePath: [],
    description: 'Date',
  },
  value: '15/01/2027',
  isSensitive: false,
};

function opened(
  events: readonly RecordingEvent[],
  inputs: readonly InputDeclaration[] = [],
): AppState {
  const base = editableWith(events);
  const editable = {
    ...base,
    recording: { ...base.recording, ...(inputs.length > 0 ? { inputs } : {}) },
  };
  return appReducer(initialState(), {
    type: 'editor-opened',
    opened: editable,
  });
}

function editor(state: AppState): EditorScreen {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return state.screen;
}

function change(state: AppState, ...changes: EditorChange[]): AppState {
  return changes.reduce<AppState>(
    (current, item) => appReducer(current, { type: 'editor', change: item }),
    state,
  );
}

function typed(state: AppState, text: string): AppState {
  const actions = Array.from(text, (character): AppAction => ({
    type: 'edit-text',
    edit: { kind: 'insert', text: character },
  }));
  return actions.reduce(appReducer, state);
}

function form(...actions: ConditionAction[]): EditorChange[] {
  return actions.map((action) => ({ kind: 'edit-condition', action }));
}

/** The name is typed, then the type is cycled to date and a default typed. */
function addDateInput(state: AppState): AppState {
  const named = typed(
    change(state, { kind: 'open-inputs' }, { kind: 'panel', action: 'add' }),
    'from',
  );
  const dated = change(
    named,
    ...form('next', 'cycle-forward', 'cycle-forward', 'cycle-forward'),
  );
  const withDefault = change(dated, ...form('next', 'cycle-forward', 'next'));
  return change(typed(withDefault, '+1'), { kind: 'apply-edit' });
}

describe('src/tui/domain/reduce-editor.ts inputs panel', () => {
  it('opens the panel on the first input and leaves it with escape', () => {
    const panel = change(opened([clickAt(0)], [FROM]), { kind: 'open-inputs' });
    expect(editor(panel).mode).toEqual({ kind: 'inputs', cursor: 0 });
    const closed = change(panel, { kind: 'close-mode' });
    expect(editor(closed).mode.kind).toBe('browse');
  });

  it('adds a date input through its form and leaves the draft unsaved', () => {
    const state = addDateInput(opened([clickAt(0)]));
    expect(editor(state).mode).toEqual({ kind: 'inputs', cursor: 0 });
    expect(editor(state).draft.inputs).toEqual([FROM]);
    expect(isDirty(editor(state))).toBe(true);
    expect(editor(state).history).toHaveLength(1);
  });

  it('keeps the form open with the reason when a field is invalid', () => {
    const start = change(
      opened([clickAt(0)]),
      { kind: 'open-inputs' },
      { kind: 'panel', action: 'add' },
    );
    const refused = change(start, { kind: 'apply-edit' });
    expect(editor(refused).mode.kind).toBe('input-form');
    expect(editor(refused).error).toMatch(/^Name: /u);
    expect(editor(refused).history).toHaveLength(0);
  });

  it('returns to the panel when the form is cancelled', () => {
    const form = change(
      opened([clickAt(0)], [FROM]),
      { kind: 'open-inputs' },
      { kind: 'panel', action: 'edit' },
    );
    expect(editor(form).mode.kind).toBe('input-form');
    const back = change(form, { kind: 'close-mode' });
    expect(editor(back).mode).toEqual({ kind: 'inputs', cursor: 0 });
  });

  it('edits an input in place and treats an unchanged form as no change', () => {
    const start = change(
      opened([clickAt(0)], [FROM]),
      { kind: 'open-inputs' },
      { kind: 'panel', action: 'edit' },
    );
    const same = change(start, { kind: 'apply-edit' });
    expect(editor(same).history).toHaveLength(0);
    expect(editor(same).mode.kind).toBe('inputs');
    expect(isDirty(editor(same))).toBe(false);
  });

  it('refuses to edit or delete when no input is selected', () => {
    const panel = change(opened([clickAt(0)]), { kind: 'open-inputs' });
    expect(editor(change(panel, { kind: 'panel', action: 'edit' })).error).toBe(
      'No input is selected.',
    );
    expect(
      editor(change(panel, { kind: 'panel', action: 'delete' })).error,
    ).toBe('No input is selected.');
  });

  it('deletes an unused input and undo brings it back', () => {
    const start = change(
      opened([clickAt(0)], [FROM]),
      { kind: 'open-inputs' },
      { kind: 'panel', action: 'delete' },
    );
    expect(editor(start).draft.inputs).toEqual([]);
    expect(editor(start).mode.kind).toBe('inputs');
    const back = change(change(start, { kind: 'close-mode' }), {
      kind: 'undo',
    });
    expect(editor(back).draft.inputs).toEqual([FROM]);
    expect(isDirty(editor(back))).toBe(false);
  });

  it('refuses to delete an input a step uses and names the step', () => {
    const bound = {
      ...DATE_FILL,
      value: { kind: 'input', name: 'from' },
    } as RecordingEvent;
    const state = change(
      opened([clickAt(0), bound], [FROM]),
      { kind: 'open-inputs' },
      { kind: 'panel', action: 'delete' },
    );
    expect(editor(state).error).toBe('Input from is used by step 2.');
    expect(editor(state).draft.inputs).toEqual([FROM]);
  });

  it('moves the selection of the panel, never past its ends', () => {
    const second: InputDeclaration = { ...FROM, name: 'to' };
    const panel = change(opened([clickAt(0)], [FROM, second]), {
      kind: 'open-inputs',
    });
    const down = appReducer(panel, { type: 'move-selection', delta: 5 });
    expect(editor(down).mode).toEqual({ kind: 'inputs', cursor: 1 });
    const up = appReducer(down, { type: 'move-selection', delta: -5 });
    expect(editor(up).mode).toEqual({ kind: 'inputs', cursor: 0 });
    expect(editor(up).cursor.selected).toBe(0);
  });

  it('opens the panel only while browsing', () => {
    const moving = change(
      opened([clickAt(0)]),
      { kind: 'toggle-move' },
      { kind: 'open-inputs' },
    );
    expect(editor(moving).mode.kind).toBe('move');
  });
});

describe('src/tui/domain/reduce-editor.ts bindings', () => {
  const start = opened([clickAt(0), DATE_FILL], [FROM]);
  const onFill = appReducer(start, { type: 'move-selection', delta: 1 });

  it('binds a date field to an input with a format', () => {
    const bound = change(
      onFill,
      { kind: 'begin-bind' },
      ...form('cycle-forward', 'next', 'next', 'cycle-forward'),
    );
    const applied = change(bound, { kind: 'apply-edit' });
    const step = editor(applied).draft.events[1];
    expect(step).toMatchObject({
      value: { kind: 'input', name: 'from', format: 'iso' },
    });
    expect(editor(applied).mode.kind).toBe('browse');
    expect(editor(applied).history).toHaveLength(1);
  });

  it('binds to a template and back to the literal text', () => {
    const template = typed(
      change(
        onFill,
        { kind: 'begin-bind' },
        ...form('cycle-forward', 'cycle-forward', 'next'),
      ),
      'Ref {from}',
    );
    const withTemplate = change(template, { kind: 'apply-edit' });
    expect(editor(withTemplate).draft.events[1]).toMatchObject({
      value: { kind: 'template', text: 'Ref {from}' },
    });
    const again = typed(
      change(
        withTemplate,
        { kind: 'begin-bind' },
        ...form('cycle-forward', 'next'),
      ),
      'plain',
    );
    const literal = change(again, { kind: 'apply-edit' });
    expect(editor(literal).draft.events[1]).toMatchObject({ value: 'plain' });
    expect(editor(literal).history).toHaveLength(2);
  });

  it('refuses to bind a step that has no value to bind', () => {
    const refused = change(opened([clickAt(0)]), { kind: 'begin-bind' });
    expect(editor(refused).error).toBe(
      'Select a fill or a goto to bind its value.',
    );
    expect(editor(refused).mode.kind).toBe('browse');
  });

  it('keeps the form open with the message when a template is invalid', () => {
    const state = typed(
      change(onFill, { kind: 'begin-bind' }, ...form('cycle-back', 'next')),
      '{open',
    );
    const refused = change(state, { kind: 'apply-edit' });
    expect(editor(refused).mode.kind).toBe('bind-form');
    expect(editor(refused).error).toMatch(/^Template: /u);
  });

  it('cancels a binding without changing the step', () => {
    const state = change(
      onFill,
      { kind: 'begin-bind' },
      { kind: 'close-mode' },
    );
    expect(editor(state).mode.kind).toBe('browse');
    expect(editor(state).draft.events[1]).toMatchObject({
      value: '15/01/2027',
    });
  });
});
