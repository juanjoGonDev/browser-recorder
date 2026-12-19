import { describe, expect, it } from 'vitest';
import { validateLabel } from '../../../src/certificate-vault/domain/certificate-label.ts';

describe('src/certificate-vault/domain/certificate-label.ts', () => {
  it('trims and accepts 1 to 60 printable characters', () => {
    expect(validateLabel('  FNMT personal  ', [])).toEqual({
      isValid: true,
      label: 'FNMT personal',
    });
    expect(validateLabel('a'.repeat(60), []).isValid).toBe(true);
    expect(validateLabel('a', []).isValid).toBe(true);
  });

  it('rejects 61 characters, empty and whitespace-only labels', () => {
    expect(validateLabel('a'.repeat(61), [])).toEqual({
      isValid: false,
      problem: 'format',
    });
    expect(validateLabel('', [])).toEqual({
      isValid: false,
      problem: 'format',
    });
    expect(validateLabel('   ', []).isValid).toBe(false);
  });

  it('counts characters, not UTF-16 units', () => {
    expect(validateLabel('é'.repeat(60), []).isValid).toBe(true);
    expect(validateLabel('😀'.repeat(60), []).isValid).toBe(true);
    expect(validateLabel('😀'.repeat(61), []).isValid).toBe(false);
  });

  it('rejects control characters inside the label', () => {
    expect(validateLabel('bad\u0007label', []).isValid).toBe(false);
    expect(validateLabel('two\nlines', []).isValid).toBe(false);
    expect(validateLabel('tab\there', []).isValid).toBe(false);
  });

  it('rejects a case-insensitive collision', () => {
    expect(validateLabel('fnmt', ['FNMT'])).toEqual({
      isValid: false,
      problem: 'collision',
    });
    expect(validateLabel('fnmt2', ['FNMT']).isValid).toBe(true);
  });
});
