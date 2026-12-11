import { describe, expect, it } from 'vitest';

import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { fitBody, type BodyBlock } from '../../../src/tui/render/fit-body.ts';
import { wrappedWarningLines } from '../../../src/tui/render/warning-lines.ts';
import { noticeBlock } from '../../../src/tui/render/notice-fit.ts';
import { plainContext } from '../../support/render-context.ts';

const ORIGINS = Array.from(
  { length: 12 },
  (_, index) => `https://site${String(index)}.example.test`,
);
const NOTICE = certificateRequestNotice(ORIGINS) as string;
const ONE_ORIGIN = certificateRequestNotice(['https://secure.test']) as string;
const NARROW = plainContext({ width: 36, height: 7 });
const RANKS = { origins: 2, advice: 6 };
const ADVICE =
  'Import one under Certificates, then assign it with c in the Library.';
const ONE_LINE = '! Cert requested: see Certificates.';

const flat = (lines: readonly string[]): string =>
  lines.join(' ').replace(/\s+/gu, ' ');

function blockOf(message: string, context = NARROW): BodyBlock {
  const blocks = noticeBlock(message, context, RANKS);
  expect(blocks).toHaveLength(1);
  return blocks[0];
}

function formLines(block: BodyBlock): (readonly string[])[] {
  return (block.forms ?? []).map((form) => form.lines);
}

/** Independent oracle: wraps every candidate cut for real. */
function oracleForms(origins: string, context = NARROW): string[][] {
  const characters = Array.from(origins);
  const wrapped = (length: number): string[] =>
    wrappedWarningLines(
      `${characters.slice(0, length).join('')}… asked for a client certificate. ${ADVICE}`,
      context,
    );
  const full = wrappedWarningLines(
    `${origins} asked for a client certificate. ${ADVICE}`,
    context,
  );
  const forms: string[][] = [];
  for (let rows = Math.min(full.length - 1, context.height); rows > 0;) {
    let best = -1;
    for (let length = 0; length <= characters.length; length += 1) {
      if (wrapped(length).length <= rows) best = length;
    }
    if (best < 0) break;
    forms.push(wrapped(best));
    rows = wrapped(best).length - 1;
  }
  return forms;
}

const ORIGIN_SETS = [
  ORIGINS,
  [
    'https://www1.agenciatributaria.gob.es',
    'https://www2.agenciatributaria.gob.es',
    'https://sede.agenciatributaria.gob.es',
  ],
  [
    'https://例え.テスト',
    'https://日本語のサイト.例え.テスト',
    'https://中文网站.测试',
  ],
  [`https://${'a'.repeat(150)}.example.test`],
];

describe('src/tui/render/notice-fit.ts', () => {
  it('offers the whole notice first', () => {
    expect(blockOf(ONE_ORIGIN).lines).toEqual([
      '! https://secure.test asked for a',
      '  client certificate. Import one',
      '  under Certificates, then assign it',
      '  with c in the Library.',
    ]);
  });

  it('offers no block without a notice', () => {
    expect(noticeBlock(null, NARROW, RANKS)).toEqual([]);
  });

  it('shortens the origins and keeps the whole advice, row by row', () => {
    const shortened = formLines(blockOf(NOTICE)).slice(0, -2);
    expect(shortened.map((lines) => lines.length)).toEqual([7, 6, 5]);
    for (const lines of shortened) {
      expect(flat(lines)).toContain('https://site0');
      expect(flat(lines)).toContain(ADVICE);
      expect(flat(lines)).toContain('…');
    }
  });

  it('keeps the most origin characters each row count allows', () => {
    for (const lines of formLines(blockOf(NOTICE)).slice(0, -2)) {
      const shown = flat(lines).slice(2, flat(lines).indexOf('…'));
      const next = ORIGINS.join(', ').slice(0, shown.length + 1);
      const longer = wrappedWarningLines(
        `${next}… asked for a client certificate. ${ADVICE}`,
        NARROW,
      );
      expect(longer.length).toBeGreaterThan(lines.length);
    }
  });

  it('ends with one line that points to Certificates, after the whole advice', () => {
    const forms = formLines(blockOf(NOTICE));
    expect(forms.at(-2)).toEqual([
      '! https://site0.example.test,… asked',
      '  for a client certificate. Import',
      '  one under Certificates, then',
      '  assign it with c in the Library.',
    ]);
    expect(forms.at(-1)).toEqual([ONE_LINE]);
  });

  it('offers the advice alone when not one origin character fits beside it', () => {
    const tight = plainContext({ width: 104, height: 7 });
    expect(formLines(blockOf(NOTICE, tight)).at(-1)).toEqual([
      `! … asked for a client certificate. ${ADVICE}`,
    ]);
  });

  it('fits the one-line form to the width', () => {
    const wide = plainContext({ width: 60, height: 3 });
    const middle = plainContext({ width: 45, height: 3 });
    expect(formLines(blockOf(NOTICE, wide)).at(-1)).toEqual([
      '! A site asked for a client certificate: see Certificates.',
    ]);
    expect(formLines(blockOf(NOTICE, middle)).at(-1)).toEqual([
      '! Certificate requested: see Certificates.',
    ]);
  });

  it('ranks the origins below the advice', () => {
    const block = blockOf(NOTICE);
    const ranks = (block.forms ?? []).map((form) => form.rank);
    expect(ranks).toEqual([2, 2, 2, 2, 6]);
    expect(block.rank).toBe(6);
  });

  it('never offers a form taller than the body', () => {
    const short = plainContext({ width: 36, height: 5 });
    const heights = formLines(blockOf(NOTICE, short)).map(
      (lines) => lines.length,
    );
    expect(heights).toEqual([5, 4, 1]);
  });

  it('keeps an origin whenever the rows that the advice needs hold one', () => {
    expect(flat(fitBody([blockOf(ONE_ORIGIN)], 4))).toContain(
      'https://secure.test',
    );
    expect(fitBody([blockOf(ONE_ORIGIN)], 3)).toEqual([ONE_LINE]);
  });

  it('offers only the one-line form for a notice without the advice', () => {
    const block = blockOf('word '.repeat(30));
    expect(formLines(block)).toEqual([[ONE_LINE]]);
  });

  it('cuts the origins exactly where wrapping every cut for real would', () => {
    for (const origins of ORIGIN_SETS) {
      for (const width of [36, 41, 57, 76, 104]) {
        const context = plainContext({ width, height: 12 });
        const message = certificateRequestNotice(origins) as string;
        const expected = oracleForms(
          message.slice(
            0,
            -' asked for a client certificate. '.length - ADVICE.length,
          ),
          context,
        );
        const forms = formLines(blockOf(message, context));
        expect(forms.slice(0, expected.length)).toEqual(expected);
      }
    }
  });
});
