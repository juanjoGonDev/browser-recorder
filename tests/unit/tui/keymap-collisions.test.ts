import { describe, expect, it } from 'vitest';

import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { keymap } from '../../../src/tui/domain/keymap.ts';
import { char } from '../../support/keys.ts';
import { clicks, editableWith } from '../../support/tui-fixtures.ts';

const LETTERS = Array.from('abcdefghijklmnopqrstuvwxyz');

const CONTEXTS: Readonly<Record<string, AppState>> = {
  'mcp browse': appReducer(initialState(), {
    type: 'navigate',
    target: 'mcp',
  }),
  'editor browse': appReducer(initialState(), {
    type: 'editor-opened',
    opened: editableWith(clicks(3)),
  }),
};

/** Every letter that does something in a context, with what it does. */
function boundLetters(state: AppState): readonly [string, string][] {
  return LETTERS.flatMap((letter): [string, string][] => {
    const intent = keymap(state, char(letter));
    return intent === null ? [] : [[letter, JSON.stringify(intent)]];
  });
}

describe('keymap', () => {
  it.each(Object.entries(CONTEXTS))(
    'binds no two letters of %s to the same intent',
    (_name, state) => {
      const bound = boundLetters(state);
      const intents = bound.map(([, intent]) => intent);

      expect(bound.length).toBeGreaterThan(4);
      expect(new Set(intents).size).toBe(intents.length);
    },
  );
});
