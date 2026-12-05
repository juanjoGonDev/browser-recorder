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

  it.each([
    ['\u00b5', '\u039c', '\u03bc'],
    ['\u03d0', '\u0392', '\u03b2'],
    ['\u03d1', '\u0398', '\u03b8'],
    ['\u03d5', '\u03a6', '\u03c6'],
    ['\u03d6', '\u03a0', '\u03c0'],
    ['\u03f0', '\u039a', '\u03ba'],
    ['\u03f1', '\u03a1', '\u03c1'],
    ['\u03f5', '\u0395', '\u03b5'],
    ['\u1e9b', '\u1e60', '\u1e61'],
    ['\u1fbe', '\u0399', '\u03b9'],
    ['\u0345', '\u0399', '\u03b9'],
    ['\u1c80', '\u0412', '\u0432'],
    ['\u0131', 'I', 'i'],
  ])('folds %s like its upper case %s, to %s', (letter, upper, lower) => {
    expect(folded(`${letter}-x`)).toBe(`${lower}-x`);
    expect(folded(`${upper}-X`)).toBe(`${lower}-x`);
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
