import { describe, expect, it } from 'vitest';

import { fitDistinct, fitMiddle } from '../../../src/tui/render/fit-label.ts';
import { randomFrom } from '../../support/fit-body-checks.ts';

const LETTERS = 'AB -';
const MIN_CUT_WIDTH = 3;

/** A one-cell label of `length` characters drawn from a small alphabet. */
function labelOf(random: () => number, length: number): string {
  return Array.from(
    { length },
    () => LETTERS[Math.floor(random() * LETTERS.length)] ?? 'A',
  ).join('');
}

/** Whether two labels differ in the start or the end that a cut keeps. */
function differInKeptCells(a: string, b: string, width: number): boolean {
  const start = Math.ceil((width - 1) / 2);
  const end = Math.floor((width - 1) / 2);
  return (
    a.slice(0, start) !== b.slice(0, start) || a.slice(-end) !== b.slice(-end)
  );
}

describe('src/tui/render/fit-label.ts', () => {
  it('keeps a label that fits', () => {
    expect(fitMiddle('FNMT personal', 20)).toBe('FNMT personal');
  });

  it('keeps both ends of a long label', () => {
    expect(fitMiddle('ACME SL 2025 FNMT PERSONAL', 14)).toBe('ACME SL…RSONAL');
  });

  it('tells two labels that differ only in their last characters apart', () => {
    expect(fitMiddle('ACME SL REPRESENTANTE 2025', 14)).not.toBe(
      fitMiddle('ACME SL REPRESENTANTE 2026', 14),
    );
  });

  it('clips when there is no room for both ends', () => {
    expect(fitMiddle('abcdefgh', 2)).toBe('a…');
  });

  it('keeps the duplicate marker and the start of the label', () => {
    expect(fitDistinct('JUAN JOSE GARCIA LOPEZ (2)', 16)).toBe(
      'JUAN J…LOPEZ (2)',
    );
  });

  it('keeps the end of the label before a duplicate marker', () => {
    expect(fitDistinct('JUAN JOSE GARCIA LOPEZ - PERSONAL (2)', 24)).toBe(
      'JUAN JOSE … PERSONAL (2)',
    );
    expect(fitDistinct('JUAN JOSE GARCIA LOPEZ - EMPRESA (2)', 24)).toBe(
      'JUAN JOSE …- EMPRESA (2)',
    );
  });

  it('clips a duplicate-marked label when no room is left for both ends', () => {
    expect(fitDistinct('abcdefgh (2)', 6)).toBe('abcde…');
  });

  it('cuts the middle of a label without a marker', () => {
    expect(fitDistinct('JUAN JOSE GARCIA LOPEZ', 12)).toBe('JUAN J…LOPEZ');
  });

  it('tells two cut labels apart exactly when they differ in the kept start or end', () => {
    const random = randomFrom(5);
    for (let run = 0; run < 3000; run += 1) {
      const width = MIN_CUT_WIDTH + Math.floor(random() * 30);
      const a = labelOf(random, width + 1 + Math.floor(random() * 12));
      const b = labelOf(random, width + 1 + Math.floor(random() * 12));
      const shown = [fitMiddle(a, width), fitMiddle(b, width)];
      expect(shown[0] !== shown[1], `${a} | ${b} at ${String(width)}`).toBe(
        differInKeptCells(a, b, width),
      );
    }
  });

  it('keeps a label that fits, marker included', () => {
    expect(fitDistinct('ACME (2)', 20)).toBe('ACME (2)');
  });
});
