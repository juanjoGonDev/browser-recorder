import { flattenSteps } from '../../shared/domain/recording-event.ts';
import type { EditorChange } from './app-action.ts';
import type { EditorMode, EditorScreen } from './app-state.ts';
import type { StepDraft } from './edit-steps.ts';
import { refitCursor } from './list-window.ts';

/** Enough to walk back a long session; older drafts are dropped. */
const UNDO_LIMIT = 100;
export const BROWSE: EditorMode = { kind: 'browse' };

export type Handler<K extends EditorChange['kind']> = (
  screen: EditorScreen,
  change: Extract<EditorChange, { kind: K }>,
  rows: number,
) => EditorScreen;

export function remember(screen: EditorScreen): readonly StepDraft[] {
  return [...screen.history, screen.draft].slice(-UNDO_LIMIT);
}

/** Steps are counted in run order, every branch included. */
export function countOf(draft: StepDraft): number {
  return flattenSteps(draft.events).length;
}

export function withDraft(
  screen: EditorScreen,
  draft: StepDraft,
  rows: number,
): EditorScreen {
  const size = { count: countOf(draft), rows };
  return {
    ...screen,
    draft,
    cursor: refitCursor(screen.cursor, size),
    error: null,
    notice: null,
  };
}

/** The draft replaces the current one, which goes on the undo stack. */
export function commitDraft(
  screen: EditorScreen,
  draft: StepDraft,
  rows: number,
): EditorScreen {
  return { ...withDraft(screen, draft, rows), history: remember(screen) };
}
