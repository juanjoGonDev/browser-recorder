import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import type { DialogView } from '../../../src/tui/domain/app-views.ts';
import type { Intent } from '../../../src/tui/domain/intent.ts';
import { keymap } from '../../../src/tui/domain/keymap.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import { char, named } from '../../support/keys.ts';

function waiting(dialogType: DialogView['dialogType']): AppState {
  return {
    ...initialState(),
    screen: {
      kind: 'replay',
      browser: BRAVE_CHOICE,
      warnings: [],
      name: 'n',
      events: [],
      timing: RECORDED_TIMING,
      startedAtMs: 0,
      promptText: emptyField(''),
      view: {
        status: 'running',
        steps: [],
        errorMessage: null,
        warnings: [],
        runDirectory: null,
        pendingDialog: {
          id: 1,
          dialogType,
          message: 'Sure?',
          defaultValue: '',
        },
      },
    },
  };
}

function press(state: AppState, key: ReturnType<typeof char>): Intent | null {
  return keymap(state, key);
}

describe('src/tui/domain/keymap.ts (replay dialog)', () => {
  it('accepts, dismisses or cancels a waiting confirm', () => {
    const state = waiting('confirm');
    expect(press(state, char('a'))).toEqual({
      kind: 'respond-dialog',
      action: 'accept',
    });
    expect(press(state, char('d'))).toEqual({
      kind: 'respond-dialog',
      action: 'dismiss',
    });
    expect(press(state, char('c'))).toEqual({ kind: 'cancel-replay' });
    expect(press(state, named('escape'))).toBeNull();
  });

  it('answers a waiting prompt with Enter and Escape and types the rest', () => {
    const state = waiting('prompt');
    expect(press(state, named('return'))).toEqual({
      kind: 'respond-dialog',
      action: 'accept',
    });
    expect(press(state, named('escape'))).toEqual({
      kind: 'respond-dialog',
      action: 'dismiss',
    });
    expect(press(state, char('a'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'a' },
    });
    expect(press(state, char('c'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'c' },
    });
  });
});
