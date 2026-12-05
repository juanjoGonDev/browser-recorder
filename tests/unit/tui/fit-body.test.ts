import { describe, expect, it } from 'vitest';

import {
  REQUIRED,
  chooseForms,
  cuttableBlock,
  fitBody,
  type BodyBlock,
} from '../../../src/tui/render/fit-body.ts';

const FIELD_RANK = 4;
const ORIGINS_RANK = 2;
const HEADER_RANK = 3;
const ADVICE_RANK = 6;
const rowsOf = (count: number, name: string): string[] =>
  Array.from({ length: count }, (_, index) => `${name}${String(index)}`);

/** mulberry32 with a fixed seed: the same block sets on every run. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const PROPERTY_SEED = 7;
const PROPERTY_CASES = 4000;
const MAX_BLOCKS = 9;
const MAX_HEIGHT = 30;

function randomBlock(random: () => number, index: number): BodyBlock {
  const size = 1 + Math.floor(random() * 5);
  const lines = rowsOf(size, `b${String(index)}-`);
  const roll = random();
  if (roll < 0.15) return { lines: [''], rank: 0 };
  if (roll < 0.3) return cuttableBlock(lines, 20);
  if (roll < 0.4) return { lines: lines.slice(0, 1), rank: REQUIRED };
  const rank = 1 + Math.floor(random() * 6);
  if (roll < 0.7 || size === 1) return { lines, rank };
  const forms = Array.from({ length: size - 1 }, (_, form) => ({
    lines: lines.slice(0, size - 1 - form),
    rank: Math.min(rank, 1 + Math.floor(random() * 6)),
  }));
  return { lines, rank, forms };
}

function rungsOf(block: BodyBlock): (readonly string[])[] {
  const forms = (block.forms ?? []).map((form) => form.lines);
  return [block.lines, ...(block.compact ? [block.compact] : []), ...forms];
}

/** A row count each block could still grow by within the free rows. */
function growthViolation(
  blocks: readonly BodyBlock[],
  levels: readonly (number | null)[],
  free: number,
): string | null {
  for (const [index, block] of blocks.entries()) {
    const rungs = rungsOf(block);
    const level = levels[index] ?? null;
    const shown = level === null ? [] : (rungs[level] ?? []);
    const fuller = level === null ? rungs.at(-1) : rungs[level - 1];
    const isSpacer = block.lines.every((line) => line === '');
    if (fuller === undefined || isSpacer) continue;
    if (fuller.length - shown.length <= free) return `block ${String(index)}`;
  }
  return null;
}

/** A notice with forms of 6, 4, 3 and 1 rows, like the certificate one. */
const NOTICE: BodyBlock = {
  lines: rowsOf(6, 'full'),
  rank: ADVICE_RANK,
  forms: [
    { lines: rowsOf(4, 'short'), rank: ORIGINS_RANK },
    { lines: rowsOf(3, 'advice'), rank: ORIGINS_RANK },
    { lines: ['minimal'], rank: ADVICE_RANK },
  ],
};

describe('src/tui/render/fit-body.ts', () => {
  it('drops a label together with its field, never one of them', () => {
    const lines = fitBody(
      [
        { lines: ['Name', 'field'], rank: FIELD_RANK },
        { lines: ['e1', 'e2'], rank: REQUIRED },
      ],
      3,
    );
    expect(lines).toEqual(['e1', 'e2']);
  });

  it('keeps every block when the body fits', () => {
    const lines = fitBody(
      [
        { lines: ['Name', 'field'], rank: FIELD_RANK },
        { lines: ['e1', 'e2'], rank: REQUIRED },
      ],
      4,
    );
    expect(lines).toEqual(['Name', 'field', 'e1', 'e2']);
  });

  it('returns only the required lines when nothing else fits', () => {
    const lines = fitBody(
      [
        { lines: ['Name', 'field'], rank: FIELD_RANK },
        { lines: ['e1', 'e2'], rank: REQUIRED },
      ],
      2,
    );
    expect(lines).toEqual(['e1', 'e2']);
  });

  it('uses the compact form of a required block only after the others are gone', () => {
    const blocks = [
      { lines: ['Name', 'field'], rank: FIELD_RANK },
      { lines: ['URL', 'url-field'], rank: REQUIRED, compact: ['url-field'] },
      { lines: ['e1', 'e2', 'e3'], rank: REQUIRED },
    ];
    expect(fitBody(blocks, 7)).toEqual([
      'Name',
      'field',
      'URL',
      'url-field',
      'e1',
      'e2',
      'e3',
    ]);
    expect(fitBody(blocks, 5)).toEqual(['URL', 'url-field', 'e1', 'e2', 'e3']);
    expect(fitBody(blocks, 4)).toEqual(['url-field', 'e1', 'e2', 'e3']);
  });

  it('drops the later of two equal ranks first and spacers before fields', () => {
    const lines = fitBody(
      [
        { lines: ['a'], rank: FIELD_RANK },
        { lines: [''], rank: 0 },
        { lines: ['b'], rank: FIELD_RANK },
      ],
      2,
    );
    expect(lines).toEqual(['a', 'b']);
  });

  it('drops the later of two blocks with the same rank first', () => {
    const lines = fitBody(
      [
        { lines: ['first'], rank: FIELD_RANK },
        { lines: ['second'], rank: FIELD_RANK },
        { lines: ['third'], rank: FIELD_RANK },
        { lines: ['e1'], rank: REQUIRED },
      ],
      3,
    );
    expect(lines).toEqual(['first', 'second', 'e1']);
  });

  it('puts back the smaller blocks once a taller one has been dropped', () => {
    const lines = fitBody(
      [
        { lines: ['header'], rank: 3 },
        { lines: ['status'], rank: 4 },
        {
          lines: Array.from({ length: 8 }, (_, index) => `notice ${index}`),
          rank: 5,
        },
        { lines: ['row1'], rank: 1 },
        { lines: ['row2'], rank: 1 },
      ],
      7,
    );
    expect(lines).toEqual(['header', 'status', 'row1', 'row2']);
  });

  it('keeps the tall block whole when it fits', () => {
    const lines = fitBody(
      [
        { lines: ['header'], rank: 3 },
        { lines: ['n1', 'n2', 'n3'], rank: 5 },
        { lines: ['row1'], rank: 1 },
      ],
      4,
    );
    expect(lines).toEqual(['header', 'n1', 'n2', 'n3']);
  });

  it('puts back the highest rank first when only one dropped block fits again', () => {
    const lines = fitBody(
      [
        { lines: ['low1', 'low2'], rank: 2 },
        { lines: ['high1', 'high2'], rank: 4 },
        { lines: ['t1', 't2', 't3', 't4', 't5'], rank: 5 },
        { lines: ['e'], rank: REQUIRED },
      ],
      4,
    );
    expect(lines).toEqual(['high1', 'high2', 'e']);
  });

  it('puts back the highest rank first whatever the order of the blocks', () => {
    const lines = fitBody(
      [
        { lines: ['high1', 'high2'], rank: 4 },
        { lines: ['low1', 'low2'], rank: 2 },
        { lines: ['t1', 't2', 't3', 't4', 't5'], rank: 5 },
        { lines: ['e'], rank: REQUIRED },
      ],
      4,
    );
    expect(lines).toEqual(['high1', 'high2', 'e']);
  });

  it('never puts a blank spacer back, even when room is left', () => {
    const lines = fitBody(
      [
        { lines: [''], rank: 0 },
        { lines: ['header'], rank: 3 },
        { lines: ['t1', 't2', 't3', 't4'], rank: 5 },
        { lines: ['e'], rank: REQUIRED },
      ],
      3,
    );
    expect(lines).toEqual(['header', 'e']);
  });

  it('takes the fullest form that fits the rows left', () => {
    expect(fitBody([NOTICE], 6)).toEqual(rowsOf(6, 'full'));
    expect(fitBody([NOTICE], 5)).toEqual(rowsOf(4, 'short'));
    expect(fitBody([NOTICE], 3)).toEqual(rowsOf(3, 'advice'));
    expect(fitBody([NOTICE], 2)).toEqual(['minimal']);
  });

  it('gives each form up at its own rank', () => {
    const header = { lines: ['header'], rank: HEADER_RANK };
    expect(fitBody([header, NOTICE], 5)).toEqual([
      'header',
      ...rowsOf(4, 'short'),
    ]);
    expect(fitBody([header, NOTICE], 3)).toEqual(rowsOf(3, 'advice'));
  });

  it('drops a block with forms only after its smallest form', () => {
    const error = { lines: ['e1', 'e2'], rank: REQUIRED };
    expect(fitBody([NOTICE, error], 3)).toEqual(['minimal', 'e1', 'e2']);
    expect(fitBody([NOTICE, error], 2)).toEqual(['e1', 'e2']);
  });

  it('gives a shortened block its fuller form back when a drop leaves room', () => {
    const tall = { lines: rowsOf(5, 'tall'), rank: HEADER_RANK };
    expect(fitBody([NOTICE, tall], 6)).toEqual(rowsOf(6, 'full'));
    expect(fitBody([NOTICE, tall], 9)).toEqual([
      ...rowsOf(4, 'short'),
      ...rowsOf(5, 'tall'),
    ]);
  });

  it('cuts required text to its first rows with a marker when it alone overflows', () => {
    const target = { lines: ['❯ selected'], rank: REQUIRED };
    const error = cuttableBlock(['✖ one', '  two', '  three', '  four'], 20);
    expect(fitBody([error, target], 3)).toEqual([
      '✖ one',
      '  two…',
      '❯ selected',
    ]);
    expect(fitBody([error, target], 5)).toEqual([
      '✖ one',
      '  two',
      '  three',
      '  four',
      '❯ selected',
    ]);
  });

  it('keeps the first row of a cut text and never cuts a target', () => {
    const target = { lines: ['t1', 't2'], rank: REQUIRED };
    const error = cuttableBlock(['e1', 'e2', 'e3'], 20);
    expect(fitBody([error, target], 1)).toEqual(['e1…', 't1', 't2']);
  });

  it('puts the marker inside the width when the cut row is full', () => {
    const error = cuttableBlock(['abcdef', 'ghijkl'], 6);
    expect(fitBody([error], 1)).toEqual(['abcde…']);
  });

  it('drops the label of a required field before it cuts an error', () => {
    const field = {
      lines: ['Label', 'field'],
      rank: REQUIRED,
      compact: ['field'],
    };
    const error = cuttableBlock(['e1', 'e2', 'e3'], 20);
    expect(fitBody([field, error], 4)).toEqual(['field', 'e1', 'e2', 'e3']);
    expect(fitBody([field, error], 3)).toEqual(['field', 'e1', 'e2…']);
  });

  it('reports the form each block keeps, or null for a dropped block', () => {
    const header = { lines: ['header'], rank: HEADER_RANK };
    const row = { lines: ['row'], rank: 1 };
    expect(chooseForms([header, NOTICE, row], 5)).toEqual([0, 1, null]);
    expect(chooseForms([header, NOTICE, row], 8)).toEqual([0, 0, 0]);
  });

  it('never overflows while the required blocks fit, and never wastes a row', () => {
    const random = randomFrom(PROPERTY_SEED);
    const failures: string[] = [];
    for (let run = 0; run < PROPERTY_CASES; run += 1) {
      const count = 1 + Math.floor(random() * MAX_BLOCKS);
      const blocks = Array.from({ length: count }, (_, index) =>
        randomBlock(random, index),
      );
      const height = Math.floor(random() * MAX_HEIGHT);
      const lines = fitBody(blocks, height);
      const leastRequired = blocks
        .filter((block) => block.rank === REQUIRED)
        .reduce(
          (total, block) => total + (rungsOf(block).at(-1)?.length ?? 0),
          0,
        );
      if (leastRequired <= height && lines.length > height) {
        failures.push(`run ${String(run)}: overflow`);
      }
      const growth = growthViolation(
        blocks,
        chooseForms(blocks, height),
        height - lines.length,
      );
      if (growth !== null) failures.push(`run ${String(run)}: ${growth}`);
    }
    expect(failures.slice(0, 3)).toEqual([]);
  });
});
