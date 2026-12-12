import { flattenSteps } from '../../shared/domain/recording-event.ts';
import type { EditorChange } from './app-action.ts';
import type { EditorScreen } from './app-state.ts';
import { replaceStep, stepAt, type StepDraft } from './edit-steps.ts';
import { BROWSE, commitDraft, type Handler } from './editor-commit.ts';
import { refitCursor } from './list-window.ts';
import { emptyField } from './text-input.ts';

/** The first step, in run order, that is a dialog with no recorded answer. */
export function firstUnansweredDialog(draft: StepDraft): number | null {
  const index = flattenSteps(draft.events).findIndex(
    (event) => event.kind === 'dialog' && event.action === null,
  );
  return index < 0 ? null : index;
}

export const askDialog: Handler<'ask-dialog'> = (screen, change, rows) => {
  const event = stepAt(screen.draft.events, change.index);
  if (event?.kind !== 'dialog') return screen;
  const size = { count: flattenSteps(screen.draft.events).length, rows };
  return {
    ...screen,
    cursor: refitCursor({ ...screen.cursor, selected: change.index }, size),
    mode: {
      kind: 'dialog-answer',
      index: change.index,
      dialogType: event.dialogType,
      input: emptyField(event.defaultValue),
    },
    error: null,
    notice: null,
  };
};

type Answer = Extract<EditorChange, { kind: 'answer-dialog' }>;

function answered(screen: EditorScreen, change: Answer): StepDraft | null {
  const { mode } = screen;
  if (mode.kind !== 'dialog-answer') return null;
  const event = stepAt(screen.draft.events, mode.index);
  if (event?.kind !== 'dialog') return null;
  const isPromptAnswer =
    change.action === 'accept' && event.dialogType === 'prompt';
  const promptText = isPromptAnswer ? mode.input.value : null;
  return replaceStep(screen.draft, mode.index, {
    ...event,
    action: change.action,
    promptText,
  });
}

export const answerDialog: Handler<'answer-dialog'> = (
  screen,
  change,
  rows,
) => {
  const draft = answered(screen, change);
  if (draft === null) return screen;
  return commitDraft({ ...screen, mode: BROWSE }, draft, rows);
};
