import { describe, expect, it } from 'vitest';

import { fitDistinct, fitMiddle } from '../../../src/tui/render/fit-label.ts';
import { fitCertificate } from '../../../src/tui/render/screens/library-rows.ts';
import { cellWidth, takeEnd } from '../../../src/tui/render/layout.ts';

describe('src/tui/render/fit-label.ts', () => {
  it('keeps a label that fits', () => {
    expect(fitMiddle('FNMT personal', 20)).toBe('FNMT personal');
  });

  it('keeps both ends of a long label', () => {
    const fitted = fitMiddle('ACME SL 2025 FNMT PERSONAL', 14);
    expect(cellWidth(fitted)).toBeLessThanOrEqual(14);
    expect(fitted.startsWith('ACME SL')).toBe(true);
    expect(fitted.endsWith('SONAL')).toBe(true);
    expect(fitted).toContain('…');
  });

  it('tells two labels that differ only in their last characters apart', () => {
    expect(fitMiddle('ACME SL REPRESENTANTE 2025', 14)).not.toBe(
      fitMiddle('ACME SL REPRESENTANTE 2026', 14),
    );
  });

  it('clips when there is no room for both ends', () => {
    expect(cellWidth(fitMiddle('abcdefgh', 2))).toBeLessThanOrEqual(2);
  });

  it('keeps the duplicate marker, the way fitLabel does', () => {
    expect(fitDistinct('JUAN JOSE GARCIA LOPEZ (2)', 16).endsWith(' (2)')).toBe(
      true,
    );
  });

  it('cuts the middle of a label without a marker', () => {
    expect(fitDistinct('JUAN JOSE GARCIA LOPEZ', 12)).toBe('JUAN J…LOPEZ');
  });
});

describe('src/tui/render/screens/library-rows.ts fitCertificate', () => {
  const expired = {
    marker: '!',
    label: 'JUAN JOSE GARCIA LOPEZ - PERSONAL',
    suffix: ' (expired)',
    shortSuffix: ' (exp.)',
  };

  it('shows the whole cell when it fits', () => {
    expect(fitCertificate(expired, 60)).toBe(
      '! JUAN JOSE GARCIA LOPEZ - PERSONAL (expired)',
    );
  });

  it('keeps the status word and cuts the middle of the label', () => {
    const cell = fitCertificate(expired, 28);
    expect(cellWidth(cell)).toBeLessThanOrEqual(28);
    expect(cell.endsWith('(expired)')).toBe(true);
    expect(cell.startsWith('! JUAN')).toBe(true);
  });

  it('switches to the short status word when the label would be unreadable', () => {
    const cell = fitCertificate(
      { ...expired, suffix: ' (expiring soon)', shortSuffix: ' (soon)' },
      20,
    );
    expect(cell.endsWith('(soon)')).toBe(true);
    expect(cellWidth(cell)).toBeLessThanOrEqual(20);
  });

  it('clips when even the short word leaves no room', () => {
    expect(cellWidth(fitCertificate(expired, 8))).toBeLessThanOrEqual(8);
  });
});

describe('src/tui/render/layout.ts takeEnd', () => {
  it('takes the last characters that fit the cells', () => {
    expect(takeEnd('hello world', 5)).toBe('world');
    expect(takeEnd('hi', 5)).toBe('hi');
    expect(takeEnd('abc', 0)).toBe('');
  });
});
