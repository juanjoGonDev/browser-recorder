import type { AppState, McpMode, McpScreen } from './app-state.ts';
import type { McpView } from './app-views.ts';
import { updateScreen } from './screen-update.ts';

const NO_VIEW: McpView = {
  clients: [],
  activity: [],
  connect: { claudeCode: '', json: '' },
};

export function blankMcp(): McpScreen {
  return {
    kind: 'mcp',
    view: NO_VIEW,
    selected: 0,
    mode: 'browse',
    error: null,
    isLoading: true,
  };
}

function clamp(index: number, count: number): number {
  return Math.min(Math.max(index, 0), Math.max(count - 1, 0));
}

/** A reload keeps the selection, inside a list that may have shrunk. */
export function mcpLoaded(state: AppState, view: McpView): AppState {
  return updateScreen(state, 'mcp', (screen) => ({
    ...screen,
    view,
    selected: clamp(screen.selected, view.clients.length),
    isLoading: false,
  }));
}

export function mcpError(state: AppState, message: string | null): AppState {
  return updateScreen(state, 'mcp', (screen) => ({
    ...screen,
    error: message,
    isLoading: false,
  }));
}

export function mcpMode(state: AppState, mode: McpMode): AppState {
  return updateScreen(state, 'mcp', (screen) => ({
    ...screen,
    mode,
    error: null,
  }));
}

/** Only while browsing: a prompt is about the client it was opened on. */
export function moveMcp(state: AppState, delta: number): AppState {
  return updateScreen(state, 'mcp', (screen) =>
    screen.mode === 'browse'
      ? {
          ...screen,
          selected: clamp(screen.selected + delta, screen.view.clients.length),
        }
      : screen,
  );
}
