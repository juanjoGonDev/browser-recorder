import { describe, expect, it } from 'vitest';

import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import type {
  AppState,
  AssignCertificateMode,
  LibraryScreen,
} from '../../../src/tui/domain/app-state.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { certificateView, validEntry } from '../../support/tui-fixtures.ts';

const ALPHA = certificateView('a', 'Alpha');

function reduce(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function opened(): AppState {
  const library: LibraryScreen = {
    kind: 'library',
    entries: [validEntry('demo', 'Demo')],
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
    certificateNotice: null,
    timing: RECORDED_TIMING,
  };
  return reduce(
    { ...initialState(), screen: library },
    {
      type: 'certificate-assign-opened',
      slug: 'demo',
      certificates: [ALPHA],
      current: undefined,
      suggestedOrigins: ['https://a.test'],
    },
  );
}

function mode(state: AppState): AssignCertificateMode {
  if (state.screen.kind !== 'library') throw new Error('not the library');
  if (state.screen.mode.kind !== 'assign-certificate') {
    throw new Error('not assigning');
  }
  return state.screen.mode;
}

describe('src/tui/domain/reduce-certificate-assign.ts', () => {
  it('keeps focus on the certificate while "No certificate" is chosen', () => {
    const state = reduce(
      opened(),
      { type: 'switch-field' },
      { type: 'edit-text', edit: { kind: 'insert', text: 'x' } },
    );
    expect(mode(state).focus).toBe('certificate');
    expect(mode(state).origins.value).toBe('https://a.test');
  });

  it('moves focus to the origins once a certificate is chosen', () => {
    const state = reduce(
      opened(),
      { type: 'cycle-option', delta: 1 },
      { type: 'switch-field' },
    );
    expect(mode(state).focus).toBe('origins');
    expect(mode(reduce(state, { type: 'switch-field' })).focus).toBe(
      'certificate',
    );
  });

  it('clears the error when the picker is cancelled', () => {
    const state = reduce(
      opened(),
      { type: 'library-error', message: 'Origins must use https.' },
      { type: 'cancel-mode' },
    );
    if (state.screen.kind !== 'library') throw new Error('not the library');
    expect(state.screen.error).toBeNull();
    expect(state.screen.mode.kind).toBe('browse');
  });
});
