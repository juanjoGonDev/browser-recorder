import { describe, expect, it } from 'vitest';

import { foldToUnits } from '../../../src/replay-run-log/domain/fold-case.ts';

function folded(text: string): string {
  return String.fromCharCode(...foldToUnits(text));
}

describe('src/replay-run-log/domain/fold-case.ts', () => {
  it('lowercases ASCII and keeps the length', () => {
    expect(folded('Hunter2-SECRET')).toBe('hunter2-secret');
  });

  it('equates the long s with s and the final sigma with sigma', () => {
    expect(folded('ſ')).toBe('s');
    expect(folded('ς')).toBe('σ');
    expect(folded('ΣΑΣ')).toBe('σασ');
  });

  it('keeps a letter whose lowercase form has another length', () => {
    expect(folded('İx')).toHaveLength(2);
    expect(folded('İX')).toBe('İx');
  });

  it('folds a letter outside the basic plane and keeps a lone surrogate', () => {
    expect(folded('\u{10400}')).toBe('\u{10428}');
    expect(folded('a\uD83DB')).toBe('a\uD83Db');
    expect(folded('\uDE00A')).toBe('\uDE00a');
  });

  it('is total on text that is not a letter', () => {
    expect(folded('日本 \u{1F600}!')).toBe('日本 \u{1F600}!');
    expect(foldToUnits('')).toHaveLength(0);
  });
});
