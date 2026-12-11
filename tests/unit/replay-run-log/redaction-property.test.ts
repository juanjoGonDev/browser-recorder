import { describe, expect, it } from 'vitest';

import { cleanLogText } from '../../../src/replay-run-log/domain/clean-log-text.ts';
import { typed } from '../../support/redaction-rig.ts';

const RUNS = 20_000;
const SEED = 20_261_205;
const MIN_RUN = 4;
const WORD_ALPHABET = Array.from('abcdefXYZ0123456789');
const PUNCTUATION = Array.from('_!@#$%&*|~^=');
const WRAPPERS = Array.from("!.?,;:'`");

type Random = () => number;

/** mulberry32: a fixed seed makes a failure reproducible. */
function randomFrom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)];
}

function word(random: Random, length: number): string {
  return Array.from({ length }, () => pick(random, WORD_ALPHABET)).join('');
}

const SHAPES = [
  'plain',
  'head',
  'tail',
  'web-url',
  'multi-line',
  'upper',
] as const;
type Shape = (typeof SHAPES)[number];

function valueOf(random: Random, shape: Shape): string {
  switch (shape) {
    case 'plain':
      return word(random, 4 + Math.floor(random() * 12));
    case 'head':
      return `${word(random, 3)}${pick(random, PUNCTUATION)}${word(random, 4)}://${word(random, 4)}`;
    case 'tail':
      return `${word(random, 5)}://${word(random, 5)}${pick(random, WRAPPERS)}`;
    case 'web-url':
      return `https://${pick(random, ['', 'u:p@'])}site.test${pick(random, ['', ':443'])}/${word(random, 8)}/${word(random, 8)}${pick(random, ['?x=1', '#f', ''])}`;
    case 'multi-line':
      return `${word(random, 6)}\n${word(random, 5)}${pick(random, WRAPPERS)}`;
    case 'upper':
      return word(random, 8).toUpperCase();
  }
}

const MARKER = /\[redacted\]|\[url\]/gu;

/**
 * A run of MIN_RUN characters of `form` that `output` still holds, if any:
 * a longer run holds one at each of its positions, so these are enough.
 */
function leftOver(output: string, form: string): string {
  for (let start = 0; start + MIN_RUN <= form.length; start += 1) {
    const piece = form.slice(start, start + MIN_RUN);
    if (output.includes(piece)) return piece;
  }
  return '';
}

function formsOf(value: string): string[] {
  const lines = value.split('\n');
  return [value, ...lines, ...lines.map(encodeURIComponent)]
    .map((form) => form.toLowerCase())
    .filter((form) => form.length >= MIN_RUN);
}

const FRAME = '\u0001';
const BARE_CONTEXTS = [
  `error ${FRAME} end`,
  `error '${FRAME}' end`,
  `(${FRAME}).`,
  `fill failed for ${FRAME}!`,
];
const URL_CONTEXTS = [
  `at https://usr:PWTOKEN@ghi.test/p/${FRAME}/z?q=QRYTOKEN#FRAGTOKEN end`,
  `at https://ghi.test/p/${FRAME}?q=QRYTOKEN#FRAGTOKEN`,
  `at https://ghi.test/p?q=${FRAME}#FRAGTOKEN end`,
];
const URL_TOKENS = ['PWTOKEN', 'QRYTOKEN', 'FRAGTOKEN'];

function leaksIn(random: Random): string[] {
  const shape = pick(random, SHAPES);
  const value = valueOf(random, shape);
  const redact = typed(value);
  // A URL ends at whitespace, so a line break cannot sit inside one, and a typed
  // web URL would share its scheme with the surrounding URL.
  const canSitInUrl = shape !== 'web-url' && shape !== 'multi-line';
  const contexts = canSitInUrl
    ? [...BARE_CONTEXTS, ...URL_CONTEXTS]
    : BARE_CONTEXTS;
  const leaks: string[] = [];
  for (const context of contexts) {
    const cleaned = cleanLogText(context.replace(FRAME, value), redact);
    const output = cleaned.replaceAll(MARKER, '\u0000').toLowerCase();
    const left = formsOf(value).map((form) => leftOver(output, form));
    const tokens = URL_TOKENS.filter((token) => cleaned.includes(token));
    if (left.some((piece) => piece !== '') || tokens.length > 0) {
      leaks.push(`${JSON.stringify(value)} in ${JSON.stringify(cleaned)}`);
    }
  }
  return leaks;
}

describe('src/replay-run-log/domain/clean-log-text.ts property', () => {
  it(`leaves no 4 characters of ${RUNS} typed values and no URL credential, query or fragment`, () => {
    const random = randomFrom(SEED);
    const leaks = Array.from({ length: RUNS }, () => leaksIn(random)).flat();
    expect(leaks.slice(0, 3)).toStrictEqual([]);
    expect(leaks).toHaveLength(0);
  });
});
