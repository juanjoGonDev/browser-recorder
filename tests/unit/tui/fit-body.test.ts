import { describe, expect, it } from 'vitest';

import { REQUIRED, fitBody } from '../../../src/tui/render/fit-body.ts';

const FIELD_RANK = 4;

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
});
