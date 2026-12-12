import type { AppState, ReplayScreen } from './app-state.ts';
import type { DialogView, ReplayView } from './app-views.ts';
import type { TextEdit } from './intent.ts';
import { updateScreen } from './screen-update.ts';
import { applyEdit, emptyField } from './text-input.ts';

function isSameDialog(a: DialogView | null, b: DialogView | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.dialogType === b.dialogType &&
    a.message === b.message &&
    a.defaultValue === b.defaultValue
  );
}

export function replayUpdated(state: AppState, view: ReplayView): AppState {
  return updateScreen(state, 'replay', (screen) => {
    const dialog = view.pendingDialog ?? null;
    const isNewDialog =
      dialog !== null &&
      !isSameDialog(dialog, screen.view.pendingDialog ?? null);
    return {
      ...screen,
      view,
      ...(isNewDialog ? { promptText: emptyField(dialog.defaultValue) } : {}),
    };
  });
}

export function editReplayPrompt(state: AppState, edit: TextEdit): AppState {
  return updateScreen(state, 'replay', (screen): ReplayScreen => {
    const isPrompt = screen.view.pendingDialog?.dialogType === 'prompt';
    if (!isPrompt || screen.promptText === undefined) return screen;
    return { ...screen, promptText: applyEdit(screen.promptText, edit) };
  });
}
