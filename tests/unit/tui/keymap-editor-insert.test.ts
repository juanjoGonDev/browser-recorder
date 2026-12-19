import { describe, expect, it } from 'vitest';

import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import { forEditor } from '../../../src/tui/domain/keymap-editor.ts';
import { char } from '../../support/keys.ts';
import { clicks, editableWith } from '../../support/tui-fixtures.ts';

describe('src/tui/domain/keymap-editor.ts', () => {
  it('opens the event composer from the editor browse screen', () => {
    const state = appReducer(initialState(), {
      type: 'editor-opened',
      opened: editableWith(clicks(1)),
    });
    if (state.screen.kind !== 'editor') throw new Error('not the editor');

    expect(forEditor(state.screen, char('a'))).toEqual({
      kind: 'begin-insert-step',
    });
  });
});
