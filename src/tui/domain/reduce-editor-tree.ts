import { MAX_BRANCH_DEPTH } from '../../shared/domain/condition.ts';
import {
  describePageProblem,
  describeSeparation,
  hasFollowUpTrigger,
  pageOrderProblem,
  separatedFollowUp,
} from '../../shared/domain/page-order.ts';
import type { EditorScreen } from './app-state.ts';
import {
  deleteStep,
  sendToOtherBranch,
  stepAt,
  unwrapStep,
  wrapStep,
  type StepDraft,
  type TreeEdit,
} from './edit-steps.ts';
import { convertToPick, wrapInRepeat } from './edit-workflow-steps.ts';
import { commitDraft, type Handler } from './editor-commit.ts';
import { defaultCondition } from './editor-edits.ts';
import type { BranchAction } from './intent.ts';

const BRANCH_REFUSALS: Readonly<Record<BranchAction, string>> = {
  wrap: `An if nests at most ${String(MAX_BRANCH_DEPTH)} deep.`,
  unwrap: 'Select an if to unwrap it.',
  other: 'Select a step inside an if to send it to its other branch.',
};

/**
 * A step on a tab before it opens or after it closes breaks the script. Only
 * a draft that was sound when opened is held to it, so an odd hand-edited
 * file stays editable.
 */
export function orderRefusal(
  screen: EditorScreen,
  draft: StepDraft,
): string | null {
  const problem = pageOrderProblem(draft.events);
  const wasSound = pageOrderProblem(screen.opened.recording.events) === null;
  return problem !== null && wasSound ? describePageProblem(problem) : null;
}

/** The reason an edit is refused: broken tab order or a lost trigger. */
export function treeRefusal(
  screen: EditorScreen,
  draft: StepDraft,
): string | null {
  const order = orderRefusal(screen, draft);
  if (order !== null) return order;
  const index = separatedFollowUp(screen.draft.events, draft.events);
  return index === null ? null : describeSeparation(index);
}

function insertionRefusal(
  screen: EditorScreen,
  draft: StepDraft,
  selected: number,
): string | null {
  const order = orderRefusal(screen, draft);
  if (order !== null) return order;
  const index = separatedFollowUp(screen.draft.events, draft.events);
  if (index === null) return null;
  if (index !== selected || !hasFollowUpTrigger(draft.events, selected)) {
    return describeSeparation(index);
  }
  const withoutInsertion = deleteStep(draft, selected);
  return treeRefusal(screen, withoutInsertion);
}

export function commitInsertedTreeEdit(
  screen: EditorScreen,
  edit: TreeEdit,
  rows: number,
): EditorScreen {
  const refusal = insertionRefusal(screen, edit.draft, edit.selected);
  if (refusal !== null) return { ...screen, error: refusal, notice: null };
  const cursor = { ...screen.cursor, selected: edit.selected };
  return commitDraft(
    { ...screen, mode: { kind: 'browse' }, cursor },
    edit.draft,
    rows,
  );
}

/** A tree edit, refused when it would break the order of the tabs. */
export function commitTreeEdit(
  screen: EditorScreen,
  edit: TreeEdit,
  rows: number,
): EditorScreen {
  const refusal = treeRefusal(screen, edit.draft);
  if (refusal !== null) return { ...screen, error: refusal, notice: null };
  const cursor = { ...screen.cursor, selected: edit.selected };
  return commitDraft({ ...screen, cursor }, edit.draft, rows);
}

export const branchStep: Handler<'branch-step'> = (screen, change, rows) => {
  const { draft, cursor } = screen;
  const event = stepAt(draft.events, cursor.selected);
  if (screen.mode.kind !== 'browse' || event === undefined) return screen;
  const edit = {
    wrap: () =>
      wrapStep(draft, cursor.selected, defaultCondition(event, draft.events)),
    unwrap: () => unwrapStep(draft, cursor.selected),
    other: () => sendToOtherBranch(draft, cursor.selected),
  }[change.action]();
  if (edit === null) {
    return { ...screen, error: BRANCH_REFUSALS[change.action], notice: null };
  }
  return commitTreeEdit(screen, edit, rows);
};

export const workflowStep: Handler<'workflow-step'> = (
  screen,
  change,
  rows,
) => {
  const { draft, cursor } = screen;
  if (screen.mode.kind !== 'browse') return screen;
  const result = {
    pick: () => convertToPick(draft, cursor.selected),
    repeat: () => wrapInRepeat(draft, cursor.selected),
  }[change.action]();
  if (!result.isValid) {
    return { ...screen, error: result.message, notice: null };
  }
  return commitTreeEdit(screen, result.edit, rows);
};
