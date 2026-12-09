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
import { clicks, recordingWith } from '../../support/tui-fixtures.ts';

function editorIn(...changes: AppAction[]): AppState {
  return [
    { type: 'editor-opened', recording: recordingWith(clicks(3)) } as const,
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
});
