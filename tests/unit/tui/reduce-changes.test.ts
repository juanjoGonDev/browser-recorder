import { describe, expect, it } from 'vitest';

import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import type {
  AppState,
  ChangesScreen,
} from '../../../src/tui/domain/app-state.ts';
import type { ChangeView } from '../../../src/tui/domain/app-views.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';

function change(file: string): ChangeView {
  return {
    slug: 'booking',
    file,
    at: '2026-12-09T10:00:00.000Z',
    client: 'Claude-Code',
    tool: 'update',
    changed: 2,
    note: 'adapt',
    diff: ['~ step 1: url'],
  };
}

const ENTRIES = [change('a.json'), change('b.json'), change('c.json')];

function reduce(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function opened(): AppState {
  return reduce(
    initialState(),
    { type: 'navigate', target: 'changes' },
    { type: 'changes-loaded', entries: ENTRIES, notice: null },
  );
}

function screenOf(state: AppState): ChangesScreen {
  if (state.screen.kind !== 'changes')
    throw new Error('not the changes screen');
  return state.screen;
}

describe('src/tui/domain/reduce-changes.ts', () => {
  it('opens a loading screen and fills it when the history arrives', () => {
    const navigated = reduce(initialState(), {
      type: 'navigate',
      target: 'changes',
    });

    expect(screenOf(navigated)).toMatchObject({ isLoading: true, entries: [] });
    expect(screenOf(opened())).toMatchObject({
      isLoading: false,
      entries: ENTRIES,
      selected: 0,
      mode: 'list',
    });
  });

  it('moves the selection inside the list only while listing', () => {
    const down = reduce(opened(), { type: 'move-selection', delta: 1 });
    const past = reduce(down, { type: 'move-selection', delta: 9 });
    const detail = reduce(down, { type: 'changes-mode', mode: 'detail' });
    const held = reduce(detail, { type: 'move-selection', delta: 1 });

    expect(screenOf(down).selected).toBe(1);
    expect(screenOf(past).selected).toBe(2);
    expect(
      screenOf(reduce(past, { type: 'move-selection', delta: -9 })).selected,
    ).toBe(0);
    expect(screenOf(held).selected).toBe(1);
  });

  it('keeps the selection inside a list that shrank on reload', () => {
    const last = reduce(opened(), { type: 'move-selection', delta: 2 });

    const reloaded = reduce(last, {
      type: 'changes-loaded',
      entries: [change('a.json')],
      notice: 'Restored.',
    });

    expect(screenOf(reloaded)).toMatchObject({
      selected: 0,
      notice: 'Restored.',
      mode: 'list',
    });
  });

  it('switches mode and clears the error', () => {
    const failed = reduce(opened(), { type: 'changes-error', message: 'boom' });

    const confirming = reduce(failed, {
      type: 'changes-mode',
      mode: 'confirm-restore',
    });

    expect(screenOf(failed).error).toBe('boom');
    expect(screenOf(confirming)).toMatchObject({
      mode: 'confirm-restore',
      error: null,
    });
  });

  it('drops an action meant for a screen the user already left', () => {
    const menu = reduce(initialState(), {
      type: 'navigate',
      target: 'main-menu',
    });

    const late = reduce(menu, {
      type: 'changes-loaded',
      entries: ENTRIES,
      notice: null,
    });

    expect(late.screen.kind).toBe('main-menu');
  });
});
