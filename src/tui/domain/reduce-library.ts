import type { AppState, LibraryScreen, TimelineScreen } from './app-state.ts';
import type { LibraryEntryView } from './app-views.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import { toggleTiming } from '../../shared/domain/replay-timing.ts';
import { moveCursor, pageCursor, refitCursor } from './list-window.ts';
import { updateScreen } from './screen-update.ts';
import { emptyField } from './text-input.ts';

export function onLibrary(
  state: AppState,
  update: (screen: LibraryScreen) => LibraryScreen,
): AppState {
  return updateScreen(state, 'library', update);
}

export function libraryLoaded(
  state: AppState,
  entries: readonly LibraryEntryView[],
): AppState {
  return onLibrary(state, (screen) => ({
    ...screen,
    entries,
    isListingFailed: false,
    isLoading: false,
    cursor: refitCursor(screen.cursor, {
      count: entries.length,
      rows: state.listRows,
    }),
  }));
}

/** The entries stay as they were: a failed listing is not an empty one. */
export function libraryListingFailed(
  state: AppState,
  message: string,
): AppState {
  return onLibrary(state, (screen) => ({
    ...screen,
    error: message,
    isListingFailed: true,
    isLoading: false,
  }));
}

export function libraryError(
  state: AppState,
  message: string | null,
): AppState {
  return onLibrary(state, (screen) => ({ ...screen, error: message }));
}

/** A no-op returns the very same state, so nothing redraws for nothing. */
export function libraryNotice(
  state: AppState,
  message: string | null,
): AppState {
  const { screen } = state;
  if (screen.kind !== 'library' || screen.certificateNotice === message) {
    return state;
  }
  return {
    ...state,
    screen: { ...screen, certificateNotice: message, isNoticeDrawn: false },
  };
}

/** A frame drew the notice: from now on a key may close it. */
export function libraryNoticeDrawn(state: AppState): AppState {
  const { screen } = state;
  const isPending =
    screen.kind === 'library' &&
    screen.certificateNotice !== null &&
    screen.isNoticeDrawn !== true;
  if (!isPending) return state;
  return { ...state, screen: { ...screen, isNoticeDrawn: true } };
}

export function toggleReplayTiming(state: AppState): AppState {
  return onLibrary(state, (screen) => ({
    ...screen,
    timing: toggleTiming(screen.timing),
  }));
}

export function beginRename(state: AppState): AppState {
  return onLibrary(state, (screen) => {
    const selected = screen.entries[screen.cursor.selected];
    if (selected?.kind !== 'valid') return screen;
    return {
      ...screen,
      error: null,
      mode: { kind: 'rename', field: emptyField(selected.name) },
    };
  });
}

export function beginDelete(state: AppState): AppState {
  return onLibrary(state, (screen) =>
    screen.entries.length === 0
      ? screen
      : { ...screen, error: null, mode: { kind: 'confirm-delete' } },
  );
}

export function cancelMode(state: AppState): AppState {
  return onLibrary(state, (screen) => ({
    ...screen,
    error: null,
    mode: { kind: 'browse' },
  }));
}

export function timelineOpened(
  state: AppState,
  recording: Recording,
): AppState {
  return {
    ...state,
    screen: { kind: 'timeline', recording, cursor: { selected: 0, top: 0 } },
  };
}

function onTimeline(
  state: AppState,
  update: (screen: TimelineScreen) => TimelineScreen,
): AppState {
  return updateScreen(state, 'timeline', update);
}

export function moveListSelection(state: AppState, delta: number): AppState {
  const rows = state.listRows;
  const library = onLibrary(state, (screen) => ({
    ...screen,
    cursor: moveCursor(screen.cursor, delta, {
      count: screen.entries.length,
      rows,
    }),
  }));
  return onTimeline(library, (screen) => ({
    ...screen,
    cursor: moveCursor(screen.cursor, delta, {
      count: screen.recording.events.length,
      rows,
    }),
  }));
}

export function pageListSelection(
  state: AppState,
  direction: 'up' | 'down',
): AppState {
  const rows = state.listRows;
  const library = onLibrary(state, (screen) => ({
    ...screen,
    cursor: pageCursor(screen.cursor, direction, {
      count: screen.entries.length,
      rows,
    }),
  }));
  return onTimeline(library, (screen) => ({
    ...screen,
    cursor: pageCursor(screen.cursor, direction, {
      count: screen.recording.events.length,
      rows,
    }),
  }));
}

/** Re-fits both list cursors to a new window height. */
export function resizeLists(state: AppState, listRows: number): AppState {
  const resized = { ...state, listRows };
  const library = onLibrary(resized, (screen) => ({
    ...screen,
    cursor: refitCursor(screen.cursor, {
      count: screen.entries.length,
      rows: listRows,
    }),
  }));
  return onTimeline(library, (screen) => ({
    ...screen,
    cursor: refitCursor(screen.cursor, {
      count: screen.recording.events.length,
      rows: listRows,
    }),
  }));
}
