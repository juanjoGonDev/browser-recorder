import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { ReplayScreen } from '../../domain/app-state.ts';
import { renderField } from '../field-view.ts';
import type { RenderContext } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { emptyField } from '../../domain/text-input.ts';

const ANSWER_LABEL = 'Answer: ';

export function replayDialogLines(
  screen: ReplayScreen,
  context: RenderContext,
): string[] {
  const dialog = screen.view.pendingDialog ?? null;
  if (dialog === null || screen.view.status !== 'running') return [];
  const { style, width } = context;
  const title = `${style.warning('!')} ${dialog.dialogType} dialog: "${sanitize(dialog.message)}"`;
  if (dialog.dialogType !== 'prompt') return [title];
  const field = renderField(
    {
      field: screen.promptText ?? emptyField(dialog.defaultValue),
      width: width - ANSWER_LABEL.length,
      isFocused: true,
      placeholder: '',
    },
    style,
  );
  return [title, `${ANSWER_LABEL}${field}`];
}

export function replayDialogHints(screen: ReplayScreen): KeyHint[] | null {
  const dialog = screen.view.pendingDialog ?? null;
  if (dialog === null || screen.view.status !== 'running') return null;
  if (dialog.dialogType === 'prompt') {
    return [
      { key: 'enter', label: 'accept' },
      { key: 'esc', label: 'dismiss' },
    ];
  }
  return [
    { key: 'a', label: 'accept' },
    { key: 'd', label: 'dismiss' },
    { key: 'c', label: 'cancel' },
  ];
}
