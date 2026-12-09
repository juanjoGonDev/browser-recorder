import { describe, expect, it } from 'vitest';

import {
  checkFillText,
  checkStepUrl,
  formatSeconds,
  parsePause,
} from '../../../src/tui/domain/editor-input.ts';

const PAUSE_HELP = 'Type the pause in seconds, for example 1.5 (0 to 3600).';

describe('src/tui/domain/editor-input.ts', () => {
  describe('parsePause', () => {
    it('reads whole and decimal seconds as milliseconds', () => {
      expect(parsePause('2')).toEqual({ isValid: true, value: 2000 });
      expect(parsePause('1.5')).toEqual({ isValid: true, value: 1500 });
      expect(parsePause('0.007')).toEqual({ isValid: true, value: 7 });
      expect(parsePause(' 3600 ')).toEqual({ isValid: true, value: 3_600_000 });
    });

    it('accepts a decimal comma', () => {
      expect(parsePause('2,25')).toEqual({ isValid: true, value: 2250 });
    });

    it('refuses anything that is not a bounded number of seconds', () => {
      for (const text of ['', '-1', '1.2345', 'abc', '3600.001', '1e3', '.5']) {
        expect(parsePause(text)).toEqual({
          isValid: false,
          message: PAUSE_HELP,
        });
      }
    });
  });

  describe('formatSeconds', () => {
    it('shows milliseconds as seconds without trailing zeros', () => {
      expect(formatSeconds(1204)).toBe('1.204');
      expect(formatSeconds(250)).toBe('0.25');
      expect(formatSeconds(3000)).toBe('3');
      expect(formatSeconds(0)).toBe('0');
    });

    it('rounds a fractional millisecond and round-trips through parsePause', () => {
      expect(formatSeconds(1499.6)).toBe('1.5');
      expect(parsePause(formatSeconds(83_017))).toEqual({
        isValid: true,
        value: 83_017,
      });
    });
  });

  describe('checkStepUrl', () => {
    it('keeps a trimmed http or https URL', () => {
      expect(checkStepUrl('  https://shop.test/cart ')).toEqual({
        isValid: true,
        value: 'https://shop.test/cart',
      });
      expect(checkStepUrl('http://localhost:3000/')).toEqual({
        isValid: true,
        value: 'http://localhost:3000/',
      });
    });

    it('refuses other schemes and text that is not a URL', () => {
      for (const text of [
        'ftp://shop.test/',
        'javascript:alert(1)',
        'shop',
        '',
      ]) {
        expect(checkStepUrl(text)).toEqual({
          isValid: false,
          message: 'Type an http or https URL.',
        });
      }
    });
  });

  describe('checkFillText', () => {
    it('keeps any text of a plain field, even empty', () => {
      expect(checkFillText(' two words ', false)).toEqual({
        isValid: true,
        value: ' two words ',
      });
      expect(checkFillText('', false)).toEqual({ isValid: true, value: '' });
    });

    it('refuses an empty password, which nobody could see was erased', () => {
      expect(checkFillText('', true)).toEqual({
        isValid: false,
        message: 'Type the new password, or press esc to keep the current one.',
      });
      expect(checkFillText('s3cret', true)).toEqual({
        isValid: true,
        value: 's3cret',
      });
    });
  });
});
