import { describe, expect, it } from 'vitest';

import {
  addDays,
  localDay,
  readDayText,
  resolveDay,
  runDay,
} from '../../../src/shared/domain/calendar-day.ts';
import { MAX_RELATIVE_DAYS } from '../../../src/shared/domain/condition.ts';

const TODAY = '2027-01-14';

describe('src/shared/domain/calendar-day.ts', () => {
  it.each([
    ['2027-03-01', '2027-03-01'],
    ['today', TODAY],
    ['+3', '2027-01-17'],
    ['-14', '2026-12-31'],
    ['+0', TODAY],
  ])('reads %s as %s', (text, day) => {
    expect(readDayText(text, TODAY)).toBe(day);
  });

  it.each([
    ['a day that does not exist', '2027-02-29'],
    ['a day without padding', '2027-1-5'],
    ['a word', 'tomorrow'],
    ['a distance without a sign', '3'],
    ['a distance past the limit', `+${String(MAX_RELATIVE_DAYS + 1)}`],
    ['a fraction', '+1.5'],
    ['nothing', ''],
  ])('refuses %s', (_title, text) => {
    expect(readDayText(text, TODAY)).toBeNull();
  });

  it('accepts the largest distance either way', () => {
    expect(readDayText(`+${String(MAX_RELATIVE_DAYS)}`, TODAY)).toBe(
      '2037-01-21',
    );
    expect(readDayText(`-${String(MAX_RELATIVE_DAYS)}`, TODAY)).toBe(
      '2017-01-06',
    );
  });

  it('adds days across months, years and a leap day', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('resolves absolute and relative days against today', () => {
    expect(resolveDay({ kind: 'absolute', date: '2027-05-01' }, TODAY)).toBe(
      '2027-05-01',
    );
    expect(resolveDay({ kind: 'relative', days: -1 }, TODAY)).toBe(
      '2027-01-13',
    );
  });

  it('reads the local calendar day of a moment', () => {
    expect(localDay(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
    expect(localDay(new Date(2027, 10, 30, 0, 1))).toBe('2027-11-30');
  });

  it('runs on a pinned day when it is a real one, else on the local day', () => {
    const now = new Date(2027, 0, 5, 12);
    expect(runDay('2030-06-01', now)).toBe('2030-06-01');
    expect(runDay(undefined, now)).toBe('2027-01-05');
    expect(runDay('2030-02-30', now)).toBe('2027-01-05');
  });
});
