import { describe, expect, it } from 'vitest';

import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import type { AppState, McpScreen } from '../../../src/tui/domain/app-state.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import { mcpClient, mcpView } from '../../support/tui-fixtures.ts';

const VIEW = mcpView({
  clients: [mcpClient('a'), mcpClient('b'), mcpClient('c')],
});

function reduce(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function opened(): AppState {
  return reduce(
    initialState(),
    { type: 'navigate', target: 'mcp' },
    { type: 'mcp-loaded', view: VIEW },
  );
}

function screenOf(state: AppState): McpScreen {
  if (state.screen.kind !== 'mcp') throw new Error('not the MCP screen');
  return state.screen;
}

describe('src/tui/domain/reduce-mcp.ts', () => {
  it('opens a loading MCP screen and fills it when the data arrives', () => {
    const navigated = reduce(initialState(), {
      type: 'navigate',
      target: 'mcp',
    });

    expect(screenOf(navigated)).toMatchObject({
      isLoading: true,
      mode: 'browse',
      selected: 0,
    });
    expect(screenOf(opened())).toMatchObject({ isLoading: false, view: VIEW });
  });

  it('moves the selection within the clients', () => {
    const down = (state: AppState): AppState =>
      reduce(state, { type: 'move-selection', delta: 1 });

    expect(screenOf(down(down(down(opened())))).selected).toBe(2);
    expect(
      screenOf(reduce(opened(), { type: 'move-selection', delta: -1 }))
        .selected,
    ).toBe(0);
  });

  it('keeps the selection inside a list that shrank', () => {
    const atLast = reduce(opened(), { type: 'move-selection', delta: 2 });

    const reloaded = reduce(atLast, {
      type: 'mcp-loaded',
      view: mcpView({ clients: [mcpClient('a')] }),
    });

    expect(screenOf(reloaded).selected).toBe(0);
  });

  it('switches modes and clears an error when it does', () => {
    const failed = reduce(opened(), { type: 'mcp-error', message: 'EACCES' });

    expect(screenOf(failed).error).toBe('EACCES');
    const confirming = reduce(failed, {
      type: 'mcp-mode',
      mode: 'confirm-forget',
    });
    expect(screenOf(confirming)).toMatchObject({
      mode: 'confirm-forget',
      error: null,
    });
  });

  it('does not move the selection behind a prompt', () => {
    const confirming = reduce(opened(), {
      type: 'mcp-mode',
      mode: 'confirm-forget',
    });

    expect(
      screenOf(reduce(confirming, { type: 'move-selection', delta: 1 }))
        .selected,
    ).toBe(0);
  });

  it('stops loading when the data cannot be read', () => {
    const failed = reduce(
      initialState(),
      { type: 'navigate', target: 'mcp' },
      { type: 'mcp-error', message: 'unreadable' },
    );

    expect(screenOf(failed)).toMatchObject({
      isLoading: false,
      error: 'unreadable',
    });
  });

  it('ignores MCP data that arrives after the screen was left', () => {
    const left = reduce(opened(), { type: 'navigate', target: 'main-menu' });

    expect(reduce(left, { type: 'mcp-loaded', view: VIEW }).screen).toEqual({
      kind: 'main-menu',
      selected: 0,
    });
  });
});
