import { describe, expect, it } from 'vitest';

import {
  parseEntries,
  serializeEntry,
  type ActivityEntry,
} from '../../../src/mcp-server/domain/activity-entry.ts';

function entry(overrides: Partial<ActivityEntry> = {}): ActivityEntry {
  return {
    at: '2026-12-09T10:00:00.000Z',
    client: 'claude-code',
    tool: 'list_recordings',
    outcome: 'ok',
    summary: '3 recordings',
    ...overrides,
  };
}

describe('src/mcp-server/domain/activity-entry.ts', () => {
  it('writes one entry per line and reads it back', () => {
    const line = serializeEntry(entry());

    expect(line).not.toContain('\n');
    expect(parseEntries(`${line}\n`, 10)).toStrictEqual([entry()]);
  });

  it('keeps only the newest entries, oldest first', () => {
    const lines = ['a', 'b', 'c']
      .map((tool) => serializeEntry(entry({ tool })))
      .join('\n');

    expect(parseEntries(lines, 2).map((read) => read.tool)).toStrictEqual([
      'b',
      'c',
    ]);
  });

  it('skips lines that are not entries, such as a torn last write', () => {
    const text = [
      serializeEntry(entry({ tool: 'first' })),
      '{"at":"x","client":"c","tool":"t","outcome":"maybe","summary":null}',
      '42',
      '{"at":"2026',
      serializeEntry(entry({ tool: 'last', summary: null })),
    ].join('\n');

    expect(parseEntries(text, 10).map((read) => read.tool)).toStrictEqual([
      'first',
      'last',
    ]);
  });

  it('reads stored text as plain terminal text', () => {
    const line = serializeEntry(entry({ client: 'bad\u001b[2Jname' }));

    expect(parseEntries(line, 1)[0]?.client).toBe('bad·[2Jname');
  });

  it('reads nothing from an empty log', () => {
    expect(parseEntries('', 5)).toStrictEqual([]);
  });
});
