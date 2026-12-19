import { describe, expect, it } from 'vitest';

import {
  canonicalLengthOf,
  canonicalText,
  canonicalUnits,
} from '../../../src/replay-run-log/domain/canonical-text.ts';

function canonical(text: string): string {
  return String.fromCharCode(...canonicalUnits(text));
}

/** The original text each canonical unit comes from, unit by unit. */
function sources(text: string): string[] {
  const { starts, ends } = canonicalText(text);
  return Array.from(starts, (start, index) =>
    text.slice(start, ends[index] ?? start),
  );
}

describe('src/replay-run-log/domain/canonical-text.ts', () => {
  it('lowercases ASCII and reads a backslash as a slash', () => {
    expect(canonical('Hunter2-SECRET')).toBe('hunter2-secret');
    expect(canonical('a\\B/c')).toBe('a/b/c');
    expect(canonical('a\uff3cB\ufe68c')).toBe('a/b/c');
  });

  it.each([
    ['Straße-Admin1', 'STRASSE-ADMIN1', 'strasse-admin1'],
    ['Weiß-Kennwort', 'WEISS-KENNWORT', 'weiss-kennwort'],
    ['İnci-Secret', 'i̇nci-secret', 'inci-secret'],
    ['inci-secret', 'İNCİ-SECRET', 'inci-secret'],
    ['ẞ', 'ß', 'ss'],
    ['ﬀ', 'FF', 'ff'],
    ['café', 'café', 'café'],
    ['ǅ', 'ǆ', 'dž'],
    ['ᾳ', 'ΑΙ', 'αι'],
  ])('folds %j and %j to the same text', (typed, echoed, folded) => {
    expect(canonical(typed)).toBe(folded);
    expect(canonical(echoed)).toBe(folded);
  });

  it.each([
    ['µ', 'Μ', 'μ'],
    ['ϐ', 'Β', 'β'],
    ['ϑ', 'Θ', 'θ'],
    ['ϕ', 'Φ', 'φ'],
    ['ϖ', 'Π', 'π'],
    ['ϰ', 'Κ', 'κ'],
    ['ϱ', 'Ρ', 'ρ'],
    ['ϵ', 'Ε', 'ε'],
    ['ẛ', 'Ṡ', 'ṡ'],
    ['ι', 'Ι', 'ι'],
    ['ͅ', 'Ι', 'ι'],
    ['ᲀ', 'В', 'в'],
    ['ı', 'I', 'i'],
    ['ſ', 'S', 's'],
    ['ς', 'Σ', 'σ'],
  ])('folds %s like its upper case %s, to %s', (letter, upper, lower) => {
    expect(canonical(`${letter}-x`)).toBe(`${lower}-x`);
    expect(canonical(`${upper}-X`)).toBe(`${lower}-x`);
  });

  it('folds every sigma alike, without the final-sigma rule of a whole word', () => {
    expect(canonical('ΣΑΣ')).toBe('σασ');
  });

  it('maps every canonical unit back to the character it comes from', () => {
    expect(sources('aßÉb')).toStrictEqual(['a', 'ß', 'ß', 'É', 'b']);
    expect(sources('İx')).toStrictEqual(['İ', 'x']);
  });

  it('folds a letter outside the basic plane and keeps a lone surrogate', () => {
    expect(canonical('\u{10400}')).toBe('\u{10428}');
    expect(canonical('a\uD83DB')).toBe('a\uD83Db');
    expect(canonical('\uDE00A')).toBe('\uDE00a');
  });

  it('is total on text that is not a letter', () => {
    expect(canonical('日本 \u{1F600}!')).toBe('日本 \u{1F600}!');
    expect(canonicalUnits('')).toHaveLength(0);
    expect(canonicalText('').units).toHaveLength(0);
  });

  it('bounds the canonical length from each character alone', () => {
    expect(canonicalLengthOf('Straße')).toBe(7);
    expect(canonicalLengthOf('ﷺ')).toBe(18);
    expect(canonicalLengthOf('abc')).toBe(3);
    const texts = ['café', 'İNCİ', 'ﬃ ŉ ǰ', 'ᾳ', '\uD800x'];
    for (const text of texts) {
      expect(canonicalLengthOf(text)).toBeGreaterThanOrEqual(
        canonicalUnits(text).length,
      );
    }
  });
});
