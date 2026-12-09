import { sanitize } from '../../shared/domain/terminal-text.ts';

export interface InputPair {
  readonly name: string;
  readonly value: string;
}

export type ParsedInputPairs =
  | { readonly kind: 'parsed'; readonly pairs: readonly InputPair[] }
  | { readonly kind: 'invalid'; readonly message: string };

// The text may be a secret typed in the wrong place: it is never echoed.
const PAIR_RULE = 'Write each --input as <name>=<value>.';

/**
 * Every `--input <name>=<value>`, split at the first `=` so a value may hold
 * one. The value is text; the recording's declaration types it later.
 */
export function parseInputPairs(raw: readonly string[]): ParsedInputPairs {
  const pairs: InputPair[] = [];
  for (const text of raw) {
    const at = text.indexOf('=');
    if (at <= 0) return { kind: 'invalid', message: PAIR_RULE };
    const name = text.slice(0, at);
    if (pairs.some((pair) => pair.name === name)) {
      return {
        kind: 'invalid',
        message: `--input names "${sanitize(name)}" twice.`,
      };
    }
    pairs.push({ name, value: text.slice(at + 1) });
  }
  return { kind: 'parsed', pairs };
}
