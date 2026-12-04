import type { ChangeBrowserMode } from '../../domain/app-state.ts';
import type { RenderContext } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import type { BodyBlock } from '../fit-body.ts';
import { pickerBlocks } from './browser-pickers.ts';

export const CHANGE_BROWSER_HINTS: readonly KeyHint[] = [
  { key: 'tab', label: 'next field' },
  { key: '←→', label: 'change' },
  { key: 'enter', label: 'save' },
  { key: 'esc', label: 'cancel' },
];

/** The question shown in the status line while the picker is open. */
export function changeBrowserPrompt(
  name: string,
  context: RenderContext,
): string {
  return context.style.bold(`Browser for "${name}"`);
}

export function changeBrowserBlocks(
  mode: ChangeBrowserMode,
  context: RenderContext,
): BodyBlock[] {
  return pickerBlocks(mode, mode.focus, context);
}
