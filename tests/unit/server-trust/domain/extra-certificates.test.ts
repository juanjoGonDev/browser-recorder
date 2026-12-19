import { describe, expect, it } from 'vitest';
import { MAX_EXTRA_CA_PEM_CHARS } from '../../../../src/server-trust/domain/trust-limits.ts';
import {
  collectExtraCertificates,
  trustedUnion,
} from '../../../../src/server-trust/domain/extra-certificates.ts';

describe('src/server-trust/domain/extra-certificates.ts collectExtraCertificates', () => {
  it('keeps whole chains in origin order and removes repeats across chains', () => {
    expect(collectExtraCertificates([['A', 'B'], ['B', 'C'], ['D']])).toEqual([
      'A',
      'B',
      'C',
      'D',
    ]);
  });

  it('gives nothing for no chains and for empty chains', () => {
    expect(collectExtraCertificates([])).toEqual([]);
    expect(collectExtraCertificates([[], []])).toEqual([]);
  });

  it('drops a chain that would overflow the budget whole, and a later smaller one still fits', () => {
    const half = 'x'.repeat(MAX_EXTRA_CA_PEM_CHARS / 2 + 1);
    const otherHalf = 'w'.repeat(half.length);
    const fits = 'y'.repeat(10);
    expect(
      collectExtraCertificates([[half], [otherHalf, 'z'], [fits]]),
    ).toEqual([half, fits]);
  });

  it('keeps a chain that exactly fills the budget', () => {
    const full = 'x'.repeat(MAX_EXTRA_CA_PEM_CHARS);
    expect(collectExtraCertificates([[full], ['y']])).toEqual([full]);
  });
});

describe('src/server-trust/domain/extra-certificates.ts trustedUnion', () => {
  it('keeps the order of the lists and removes repeats', () => {
    expect(trustedUnion(['A', 'B'], ['B', 'C'], ['A', 'D'])).toEqual([
      'A',
      'B',
      'C',
      'D',
    ]);
  });

  it('works with empty lists', () => {
    expect(trustedUnion([], ['A'], [])).toEqual(['A']);
    expect(trustedUnion()).toEqual([]);
  });
});
