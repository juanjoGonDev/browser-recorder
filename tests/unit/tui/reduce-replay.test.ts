import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  ReplayScreen,
} from '../../../src/tui/domain/app-state.ts';
import type {
  DialogView,
  ReplayView,
} from '../../../src/tui/domain/app-views.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';

const PROMPT: DialogView = {
  dialogType: 'prompt',
  message: 'Name?',
  defaultValue: 'Ana',
};

function view(pendingDialog: DialogView | null): ReplayView {
  return {
    status: 'running',
    steps: [],
    errorMessage: null,
    warnings: [],
    runDirectory: null,
    pendingDialog,
  };
}

function replaying(pendingDialog: DialogView | null = null): AppState {
  const screen: ReplayScreen = {
    kind: 'replay',
    browser: BRAVE_CHOICE,
    warnings: [],
    name: 'n',
    events: [],
    timing: RECORDED_TIMING,
    startedAtMs: 0,
    view: view(pendingDialog),
  };
  return { ...initialState(), screen };
}

function typed(state: AppState, text: string): AppState {
  return appReducer(state, {
    type: 'edit-text',
    edit: { kind: 'insert', text },
  });
}

function promptOf(state: AppState): string | undefined {
  return (state.screen as ReplayScreen).promptText?.value;
}

describe('src/tui/domain/reduce-replay.ts', () => {
  it('starts the prompt at the default value of a new dialog', () => {
    const next = appReducer(replaying(), {
      type: 'replay-updated',
      view: view(PROMPT),
    });
    expect(promptOf(next)).toBe('Ana');
  });

  it('keeps what was typed while the same dialog waits', () => {
    const asked = replaying();
    const typedOn = typed(
      appReducer(asked, { type: 'replay-updated', view: view(PROMPT) }),
      'x',
    );
    const again = appReducer(typedOn, {
      type: 'replay-updated',
      view: view({ ...PROMPT }),
    });
    expect(promptOf(again)).toBe('Anax');
  });

  it('starts over for another dialog with the same text after an answer', () => {
    const typedOn = typed(
      appReducer(replaying(), { type: 'replay-updated', view: view(PROMPT) }),
      'x',
    );
    const cleared = appReducer(typedOn, {
      type: 'replay-updated',
      view: view(null),
    });
    const next = appReducer(cleared, {
      type: 'replay-updated',
      view: view({ ...PROMPT }),
    });
    expect(promptOf(next)).toBe('Ana');
  });

  it('types only into a prompt dialog', () => {
    const confirm: DialogView = {
      ...PROMPT,
      dialogType: 'confirm',
      defaultValue: '',
    };
    const next = typed(
      appReducer(replaying(), { type: 'replay-updated', view: view(confirm) }),
      'x',
    );
    expect(promptOf(next)).toBe('');
    expect(promptOf(typed(replaying(), 'x'))).toBeUndefined();
  });
});
