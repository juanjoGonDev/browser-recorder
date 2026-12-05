import type { AssignCertificateMode } from '../../domain/app-state.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { RenderContext } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import type { BodyBlock } from '../fit-body.ts';
import { certificatePickerBlocks } from './certificate-picker-lines.ts';
import { NOTE_RANK } from './picker-layout.ts';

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

export function certificateAssignBlocks(
  mode: AssignCertificateMode,
  context: RenderContext,
): BodyBlock[] {
  const notice: BodyBlock[] =
    mode.notice === null
      ? []
      : [
          {
            lines: [`  ${context.style.warning(`! ${sanitize(mode.notice)}`)}`],
            rank: NOTE_RANK,
          },
        ];
  return [...notice, ...certificatePickerBlocks(mode, mode.focus, context)];
}

export function certificateAssignLines(
  mode: AssignCertificateMode,
  context: RenderContext,
): string[] {
  return certificateAssignBlocks(mode, context).flatMap((block) => block.lines);
}
