import { describe, expect, it } from 'vitest';

import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { keymap } from '../../../src/tui/domain/keymap.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { char, named } from '../../support/keys.ts';
import { clicks, editableWith, visibleIf } from '../../support/tui-fixtures.ts';

function editorIn(...changes: AppAction[]): AppState {
  return [
    { type: 'editor-opened', opened: editableWith(clicks(3)) } as const,
    ...changes,
  ].reduce<AppState>(appReducer, initialState());
}

const BROWSING = editorIn();
const MOVING = editorIn({ type: 'editor', change: { kind: 'toggle-move' } });
const EDITING = editorIn({
  type: 'editor',
  change: { kind: 'begin-edit', target: 'pause' },
});
const ASKING = editorIn({
  type: 'editor',
  change: { kind: 'request-discard' },
});

function conditionIn(...changes: AppAction[]): AppState {
  const actions: AppAction[] = [
    {
      type: 'editor-opened',
      opened: editableWith([visibleIf(0, clicks(2))]),
    },
    { type: 'editor', change: { kind: 'begin-edit', target: 'value' } },
    ...changes,
  ];
  return actions.reduce<AppState>(appReducer, initialState());
}

/** The form opens on its window, which is typed. */
const ON_WINDOW = conditionIn();
const ON_CHECK = conditionIn({
  type: 'editor',
  change: { kind: 'edit-condition', action: 'next' },
});

describe('src/tui/domain/keymap.ts editor', () => {
  it('maps the browse keys to the editor operations', () => {
    expect(keymap(BROWSING, char('e'))).toEqual({
      kind: 'edit-step',
      target: 'value',
    });
    expect(keymap(BROWSING, char('p'))).toEqual({
      kind: 'edit-step',
      target: 'pause',
    });
    expect(keymap(BROWSING, char('m'))).toEqual({ kind: 'toggle-move' });
    expect(keymap(BROWSING, char('d'))).toEqual({ kind: 'delete-step' });
    expect(keymap(BROWSING, char('u'))).toEqual({ kind: 'undo' });
    expect(keymap(BROWSING, char('s'))).toEqual({ kind: 'save-edits' });
    expect(keymap(BROWSING, named('escape'))).toEqual({ kind: 'cancel' });
  });

  it('selects steps with the list keys while browsing', () => {
    expect(keymap(BROWSING, named('down'))).toEqual({
      kind: 'move-selection',
      delta: 1,
    });
    expect(keymap(BROWSING, char('k'))).toEqual({
      kind: 'move-selection',
      delta: -1,
    });
    expect(keymap(BROWSING, named('pagedown'))).toEqual({
      kind: 'page-selection',
      direction: 'down',
    });
  });

  it('does not quit on q, so a stray key never drops the draft', () => {
    expect(keymap(BROWSING, char('q'))).toBeNull();
    expect(keymap(BROWSING, named('c', { ctrl: true }))).toEqual({
      kind: 'quit',
    });
  });

  it('moves the grabbed step with the arrows and drops it on enter, esc or m', () => {
    expect(keymap(MOVING, named('up'))).toEqual({
      kind: 'move-step',
      delta: -1,
    });
    expect(keymap(MOVING, char('j'))).toEqual({ kind: 'move-step', delta: 1 });
    for (const key of [named('return'), named('escape'), char('m')]) {
      expect(keymap(MOVING, key)).toEqual({ kind: 'toggle-move' });
    }
    expect(keymap(MOVING, char('d'))).toBeNull();
  });

  it('types into the open field, applies on enter and cancels on esc', () => {
    expect(keymap(EDITING, char('d'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'd' },
    });
    expect(keymap(EDITING, named('return'))).toEqual({ kind: 'submit' });
    expect(keymap(EDITING, named('escape'))).toEqual({ kind: 'cancel' });
    expect(keymap(EDITING, named('down'))).toBeNull();
  });

  it('answers the discard question with y only', () => {
    expect(keymap(ASKING, char('y'))).toEqual({
      kind: 'answer-confirm',
      isYes: true,
    });
    expect(keymap(ASKING, named('return'))).toEqual({
      kind: 'answer-confirm',
      isYes: false,
    });
    expect(keymap(ASKING, char('s'))).toBeNull();
  });

  it('opens the editor from the Library with e', () => {
    const library = appReducer(initialState(), {
      type: 'navigate',
      target: 'library',
    });
    expect(library.screen).toMatchObject({ timing: RECORDED_TIMING });
    expect(keymap(library, char('e'))).toEqual({ kind: 'open-editor' });
  });

  it('wraps, unwraps and sends to the other branch with i, x and o', () => {
    expect(keymap(BROWSING, char('i'))).toEqual({
      kind: 'branch-step',
      action: 'wrap',
    });
    expect(keymap(BROWSING, char('x'))).toEqual({
      kind: 'branch-step',
      action: 'unwrap',
    });
    expect(keymap(BROWSING, char('o'))).toEqual({
      kind: 'branch-step',
      action: 'other',
    });
  });

  it('walks the condition form and adds or removes checks', () => {
    for (const state of [ON_WINDOW, ON_CHECK]) {
      expect(keymap(state, named('up'))).toEqual({
        kind: 'edit-condition',
        action: 'previous',
      });
      for (const key of [named('down'), named('tab')]) {
        expect(keymap(state, key)).toEqual({
          kind: 'edit-condition',
          action: 'next',
        });
      }
      expect(keymap(state, named('n', { ctrl: true }))).toEqual({
        kind: 'edit-condition',
        action: 'add',
      });
      expect(keymap(state, named('r', { ctrl: true }))).toEqual({
        kind: 'edit-condition',
        action: 'remove',
      });
      expect(keymap(state, named('return'))).toEqual({ kind: 'submit' });
      expect(keymap(state, named('escape'))).toEqual({ kind: 'cancel' });
    }
  });

  it('types into a typed field and cycles a choice with the arrows', () => {
    expect(keymap(ON_WINDOW, char('3'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: '3' },
    });
    expect(keymap(ON_WINDOW, named('left'))).toMatchObject({
      kind: 'edit-text',
    });
    expect(keymap(ON_CHECK, named('left'))).toEqual({
      kind: 'edit-condition',
      action: 'cycle-back',
    });
    expect(keymap(ON_CHECK, named('right'))).toEqual({
      kind: 'edit-condition',
      action: 'cycle-forward',
    });
    expect(keymap(ON_CHECK, char('3'))).toBeNull();
  });

  it('answers the delete question with y only', () => {
    const asking = [
      {
        type: 'editor-opened',
        opened: editableWith([visibleIf(0, clicks(2))]),
      } as const,
      { type: 'editor', change: { kind: 'delete-step' } } as const,
    ].reduce<AppState>(appReducer, initialState());
    expect(keymap(asking, char('y'))).toEqual({
      kind: 'answer-confirm',
      isYes: true,
    });
    expect(keymap(asking, named('return'))).toEqual({
      kind: 'answer-confirm',
      isYes: false,
    });
  });

  it('maps n to the inputs panel and b to the binding form while browsing', () => {
    expect(keymap(BROWSING, char('n'))).toEqual({ kind: 'open-inputs' });
    expect(keymap(BROWSING, char('b'))).toEqual({ kind: 'bind-step' });
  });

  it('maps the panel keys and leaves typing keys alone', () => {
    const panel = editorIn({ type: 'editor', change: { kind: 'open-inputs' } });
    expect(keymap(panel, char('a'))).toEqual({
      kind: 'input-panel',
      action: 'add',
    });
    expect(keymap(panel, char('e'))).toEqual({
      kind: 'input-panel',
      action: 'edit',
    });
    expect(keymap(panel, named('return'))).toEqual({
      kind: 'input-panel',
      action: 'edit',
    });
    expect(keymap(panel, char('d'))).toEqual({
      kind: 'input-panel',
      action: 'delete',
    });
    expect(keymap(panel, named('down'))).toEqual({
      kind: 'move-selection',
      delta: 1,
    });
    expect(keymap(panel, named('escape'))).toEqual({ kind: 'cancel' });
    expect(keymap(panel, char('x'))).toBeNull();
  });

  it('types in the name of an input form and cycles its type with space or the arrows', () => {
    const panel = editorIn(
      { type: 'editor', change: { kind: 'open-inputs' } },
      { type: 'editor', change: { kind: 'panel', action: 'add' } },
    );
    expect(keymap(panel, char('f'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'f' },
    });
    const onType = appReducer(panel, {
      type: 'editor',
      change: { kind: 'edit-condition', action: 'next' },
    });
    expect(keymap(onType, char(' '))).toEqual({
      kind: 'edit-condition',
      action: 'cycle-forward',
    });
    expect(keymap(onType, named('left'))).toEqual({
      kind: 'edit-condition',
      action: 'cycle-back',
    });
    expect(keymap(onType, named('return'))).toEqual({ kind: 'submit' });
    expect(keymap(onType, named('escape'))).toEqual({ kind: 'cancel' });
  });
});
