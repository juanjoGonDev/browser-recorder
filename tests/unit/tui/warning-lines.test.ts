import { describe, expect, it } from 'vitest';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import {
  warningLines,
  wrappedWarningLines,
} from '../../../src/tui/render/warning-lines.ts';
import { plainContext } from '../../support/render-context.ts';

const LONG =
  'https://secure.test, https://other.test and https://third.test asked for a client certificate. Import one under Certificates, then assign it with c in the Library.';

describe('src/tui/render/warning-lines.ts', () => {
  describe('warningLines', () => {
    it('shows one marked line per caution', () => {
      expect(warningLines(['one', 'two'], plainContext())).toEqual([
        '! one',
        '! two',
      ]);
    });
  });

  describe('wrappedWarningLines', () => {
    it('keeps a short notice on one marked line', () => {
      expect(wrappedWarningLines('Short notice.', plainContext())).toEqual([
        '! Short notice.',
      ]);
    });

    it('wraps a long notice to the width with an indented continuation', () => {
      const context = plainContext({ width: 80 });
      const lines = wrappedWarningLines(LONG, context);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines[0]?.startsWith('! ')).toBe(true);
      for (const line of lines.slice(1))
        expect(line.startsWith('  ')).toBe(true);
      for (const line of lines) {
        expect(cellWidth(line)).toBeLessThanOrEqual(80);
      }
    });

    it('loses no word when it wraps', () => {
      const lines = wrappedWarningLines(LONG, plainContext({ width: 40 }));
      const words = lines.join(' ').replace(/^! /u, '').split(/\s+/u);
      expect(words.filter((word) => word !== '!')).toEqual(LONG.split(' '));
    });

    it('wraps narrower when the terminal is narrower', () => {
      const wide = wrappedWarningLines(LONG, plainContext({ width: 80 }));
      const narrow = wrappedWarningLines(LONG, plainContext({ width: 40 }));
      expect(narrow.length).toBeGreaterThan(wide.length);
    });

    it('strips terminal control sequences from the text', () => {
      const lines = wrappedWarningLines(
        'bad \u001b[31mred\u001b[0m',
        plainContext(),
      );
      expect(lines.join('')).not.toContain('\u001b');
    });
  });
});
