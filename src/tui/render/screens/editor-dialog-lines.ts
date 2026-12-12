import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { stepAt } from '../../domain/edit-steps.ts';
import { renderField } from '../field-view.ts';
import type { BodyBlock } from '../fit-body.ts';
import { cellWidth, clip } from '../layout.ts';
import {
  messageBlocks,
  required,
  type EditorView,
} from './editor-form-lines.ts';

const ANSWER_LABEL = 'Answer: ';

/** The dialog that has no answer yet, and the field of a prompt. */
export function dialogAnswerBlocks(view: EditorView): BodyBlock[] {
  const { screen, context } = view;
  const { mode } = screen;
  if (mode.kind !== 'dialog-answer') return [];
  const event = stepAt(screen.draft.events, mode.index);
  const message = event?.kind === 'dialog' ? event.message : '';
  const { style, width } = context;
  const title = `${style.warning('!')} ${mode.dialogType} dialog "${sanitize(message)}" has no recorded answer`;
  const lines = [clip(title, width)];
  if (mode.dialogType === 'prompt') {
    const field = renderField(
      {
        field: { ...mode.input, value: sanitize(mode.input.value) },
        width: Math.max(1, width - cellWidth(ANSWER_LABEL)),
        isFocused: true,
        placeholder: '',
      },
      style,
    );
    lines.push(clip(`${style.bold(ANSWER_LABEL)}${field}`, width));
  }
  return [...lines.map(required), ...messageBlocks(view)];
}
