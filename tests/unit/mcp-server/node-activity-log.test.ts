import { appendFileSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import { createNodeActivityLog } from '../../../src/mcp-server/adapters/node-activity-log.ts';
import type { ActivityEntry } from '../../../src/mcp-server/domain/activity-entry.ts';
import { atomicWriteFile } from '../../../src/script-library/adapters/atomic-write-file.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

function entry(tool: string): ActivityEntry {
  return {
    at: '2026-12-09T10:00:00.000Z',
    client: 'claude-code',
    tool,
    outcome: 'ok',
    summary: null,
  };
}

describe('src/mcp-server/adapters/node-activity-log.ts', () => {
  let folder: string;

  beforeEach(() => {
    folder = path.join(createScratchDir('mcp-activity-'), 'mcp');
  });

  it('reads nothing before the first call', async () => {
    const log = createNodeActivityLog({ folder, atomicWrite: atomicWriteFile });

    await expect(log.recent(5)).resolves.toStrictEqual([]);
  });

  it('appends one line per entry and reads the newest back', async () => {
    const log = createNodeActivityLog({ folder, atomicWrite: atomicWriteFile });

    for (const tool of ['a', 'b', 'c']) await log.append(entry(tool));

    const lines = readFileSync(path.join(folder, 'activity.jsonl'), 'utf8')
      .trim()
      .split('\n');
    expect(lines).toHaveLength(3);
    expect((await log.recent(2)).map((read) => read.tool)).toStrictEqual([
      'b',
      'c',
    ]);
  });

  it('keeps only the newest entries once the file grows past its bound', async () => {
    const log = createNodeActivityLog({
      folder,
      atomicWrite: atomicWriteFile,
      maxBytes: 400,
      keptEntries: 2,
    });

    for (const tool of ['a', 'b', 'c', 'd', 'e']) await log.append(entry(tool));

    const file = path.join(folder, 'activity.jsonl');
    expect(statSync(file).size).toBeLessThanOrEqual(400);
    expect((await log.recent(10)).map((read) => read.tool)).toContain('e');
    expect((await log.recent(10)).map((read) => read.tool)).not.toContain('a');
  });

  it('skips a torn line another process left behind', async () => {
    const log = createNodeActivityLog({ folder, atomicWrite: atomicWriteFile });
    await log.append(entry('a'));
    appendFileSync(path.join(folder, 'activity.jsonl'), '{"at":"2026');
    await log.append(entry('b'));

    expect((await log.recent(5)).map((read) => read.tool)).toStrictEqual(['a']);
  });
});
