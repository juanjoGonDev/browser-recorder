import type { AppState, ChangesMode, ChangesScreen } from './app-state.ts';
import type { ChangeView } from './app-views.ts';
import { updateScreen } from './screen-update.ts';

export function blankChanges(): ChangesScreen {
  return {
    kind: 'changes',
    entries: [],
    selected: 0,
    mode: 'list',
    error: null,
    notice: null,
    isLoading: true,
  };
}

function clamp(index: number, count: number): number {
  return Math.min(Math.max(index, 0), Math.max(count - 1, 0));
}

/** A reload goes back to the list, keeping the selection inside it. */
export function changesLoaded(
  state: AppState,
  entries: readonly ChangeView[],
  notice: string | null,
): AppState {
  return updateScreen(state, 'changes', (screen) => ({
    ...screen,
    entries,
    selected: clamp(screen.selected, entries.length),
    mode: 'list',
    error: null,
    notice,
    isLoading: false,
  }));
}

export function changesError(
  state: AppState,
  message: string | null,
): AppState {
  return updateScreen(state, 'changes', (screen) => ({
    ...screen,
    error: message,
    isLoading: false,
  }));
}

export function changesMode(state: AppState, mode: ChangesMode): AppState {
  return updateScreen(state, 'changes', (screen) => ({
    ...screen,
    mode,
    error: null,
    notice: null,
  }));
}

/** Only while listing: a detail or a question is about one entry. */
export function moveChanges(state: AppState, delta: number): AppState {
  return updateScreen(state, 'changes', (screen) =>
    screen.mode === 'list'
      ? {
          ...screen,
          selected: clamp(screen.selected + delta, screen.entries.length),
        }
      : screen,
  );
}
