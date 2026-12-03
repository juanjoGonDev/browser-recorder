import type { AssignCertificateMode } from '../../domain/app-state.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { RenderContext } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { certificatePickerLines } from './certificate-picker-lines.ts';

export const CERTIFICATE_ASSIGN_HINTS: readonly KeyHint[] = [
  { key: 'tab', label: 'next field' },
  { key: '←→', label: 'change' },
  { key: 'enter', label: 'save' },
  { key: 'esc', label: 'cancel' },
];

/** The question shown in the status line while the picker is open. */
export function certificateAssignPrompt(
  name: string,
  context: RenderContext,
): string {
  return context.style.bold(`Certificate for "${name}"`);
}

export function certificateAssignLines(
  mode: AssignCertificateMode,
  context: RenderContext,
): string[] {
  const notice =
    mode.notice === null
      ? []
      : [`  ${context.style.warning(`! ${sanitize(mode.notice)}`)}`];
  return [...notice, ...certificatePickerLines(mode, mode.focus, context)];
}
