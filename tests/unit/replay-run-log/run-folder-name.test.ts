import { describe, expect, it } from 'vitest';

import {
  isRunFolderName,
  runFolderNames,
  selectRunsToRemove,
} from '../../../src/replay-run-log/domain/run-folder-name.ts';

function stamp(second: number): string {
  return `2026-03-05T14-07-${String(second).padStart(2, '0')}-123Z`;
}

describe('src/replay-run-log/domain/run-folder-name.ts', () => {
  it('names a run by its UTC instant, safe as one path segment', () => {
    const [name] = runFolderNames(new Date('2026-03-05T14:07:09.123Z'));
    expect(name).toBe('2026-03-05T14-07-09-123Z');
    expect(name).not.toMatch(/[:/\\]/u);
  });

  it('is independent of the local time zone', () => {
    const [name] = runFolderNames(new Date('2026-12-31T23:59:59.001Z'));
    expect(name).toBe('2026-12-31T23-59-59-001Z');
  });

  it('offers the plain name then suffixes 2 to 9 that sort after it', () => {
    const names = runFolderNames(new Date('2026-03-05T14:07:09.123Z'));
    expect(names).toHaveLength(9);
    expect(names.slice(0, 3)).toStrictEqual([
      '2026-03-05T14-07-09-123Z',
      '2026-03-05T14-07-09-123Z-2',
      '2026-03-05T14-07-09-123Z-3',
    ]);
    expect(names.at(-1)).toBe('2026-03-05T14-07-09-123Z-9');
    expect([...names].sort()).toStrictEqual(names);
  });

  it('sorts a suffixed name before the next millisecond', () => {
    const late = runFolderNames(new Date('2026-03-05T14:07:09.124Z'));
    const early = runFolderNames(new Date('2026-03-05T14:07:09.123Z'));
    expect([...early, ...late].sort()).toStrictEqual([...early, ...late]);
  });

  it('recognizes only names it makes', () => {
    expect(isRunFolderName(stamp(1))).toBe(true);
    expect(isRunFolderName(`${stamp(1)}-4`)).toBe(true);
    expect(isRunFolderName(`${stamp(1)}-10`)).toBe(false);
    expect(isRunFolderName(`${stamp(1)}-1`)).toBe(false);
    expect(isRunFolderName('notes.txt')).toBe(false);
    expect(isRunFolderName('2026-03-05')).toBe(false);
    expect(isRunFolderName('../2026-03-05T14-07-09-123Z')).toBe(false);
  });

  it('removes the oldest run when an eleventh arrives', () => {
    const names = Array.from({ length: 11 }, (_, index) => stamp(index));
    expect(selectRunsToRemove(names, stamp(10))).toStrictEqual([stamp(0)]);
  });

  it('keeps ten and removes several older ones', () => {
    const names = Array.from({ length: 14 }, (_, index) => stamp(index));
    expect(selectRunsToRemove(names, stamp(13))).toStrictEqual([
      stamp(0),
      stamp(1),
      stamp(2),
      stamp(3),
    ]);
  });

  it('orders by name whatever order the directory listed them in', () => {
    const listed = [5, 12, 0, 9, 13, 2, 11, 7, 1, 10, 4, 8, 3, 6].map(stamp);
    const removed = selectRunsToRemove(listed, stamp(13));
    expect([...removed].sort()).toStrictEqual([
      stamp(0),
      stamp(1),
      stamp(2),
      stamp(3),
    ]);
  });

  it('removes nothing while ten or fewer runs exist', () => {
    const names = Array.from({ length: 10 }, (_, index) => stamp(index));
    expect(selectRunsToRemove(names, stamp(9))).toStrictEqual([]);
  });

  it('never touches entries that are not run folders', () => {
    const runs = Array.from({ length: 11 }, (_, index) => stamp(index));
    const removed = selectRunsToRemove(
      ['notes.txt', '.DS_Store', 'backup', ...runs],
      stamp(10),
    );
    expect(removed).toStrictEqual([stamp(0)]);
  });

  it('always keeps the run just written, even when the clock put it first', () => {
    const names = Array.from({ length: 11 }, (_, index) => stamp(index));
    const removed = selectRunsToRemove(names, stamp(0));
    expect(removed).toStrictEqual([stamp(1)]);
    expect(removed).not.toContain(stamp(0));
  });
});
