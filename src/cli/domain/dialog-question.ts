import type { DialogQuestion } from '../../shared/domain/recording-event.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';

const ACCEPT_WORDS = new Set(['a', 'accept', 'y', 'yes']);
const DISMISS_WORDS = new Set(['d', 'dismiss', 'n', 'no']);

export function dialogHeadline(dialog: DialogQuestion): string {
  return `The page opened a ${dialog.dialogType} dialog: "${sanitize(dialog.message)}"`;
}

export function parseDialogChoice(text: string): 'accept' | 'dismiss' | null {
  const word = text.trim().toLowerCase();
  if (ACCEPT_WORDS.has(word)) return 'accept';
  return DISMISS_WORDS.has(word) ? 'dismiss' : null;
}
