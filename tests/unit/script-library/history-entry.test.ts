import { describe, expect, it } from 'vitest';

import {
  parseHistoryEntry,
  type HistoryEntry,
} from '../../../src/script-library/domain/history-entry.ts';

const ENTRY: HistoryEntry = {
  version: 1,
  at: '2026-12-09T10:21:04.120Z',
  client: 'claude-code',
  tool: 'update',
  fromRevision: '9f2c4e1a7b3d5e60',
  toRevision: '51aa0c9e33d2b7f4',
  note: 'Look for slots',
  changed: 3,
  diff: ['+ 2 reload'],
  before: { events: [], inputs: [], durationMs: 9400 },
};

describe('src/script-library/domain/history-entry.ts', () => {
  it('reads an entry as written', () => {
    expect(parseHistoryEntry(JSON.parse(JSON.stringify(ENTRY)))).toStrictEqual(
      ENTRY,
    );
  });

  it('keeps the name of the entry an undo undid', () => {
    const undo = { ...ENTRY, tool: 'undo', undoes: 'a-001.json' };
    expect(parseHistoryEntry(undo)).toMatchObject({ undoes: 'a-001.json' });
  });

  it.each([
    ['not an object', 'x'],
    ['a newer version', { ...ENTRY, version: 2 }],
    ['an unknown tool', { ...ENTRY, tool: 'delete' }],
    ['a missing time', { ...ENTRY, at: undefined }],
    ['a diff of numbers', { ...ENTRY, diff: [1] }],
    [
      'events that are not a list',
      { ...ENTRY, before: { ...ENTRY.before, events: 1 } },
    ],
    [
      'a non-numeric duration',
      { ...ENTRY, before: { ...ENTRY.before, durationMs: 'x' } },
    ],
    ['no before', { ...ENTRY, before: null }],
    ['a negative count', { ...ENTRY, changed: -1 }],
  ])('reads %s as damaged', (_name, raw) => {
    expect(parseHistoryEntry(raw)).toBeNull();
  });
});
