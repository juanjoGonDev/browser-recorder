import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFileSystemRecordingRepository } from '../../../src/script-library/adapters/file-system-recording-repository.ts';
import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { createFileSystemHistory } from '../../../src/script-library/adapters/file-system-history.ts';
import type { RecordingHistory } from '../../../src/script-library/application/ports/recording-history.ts';
import type { HistoryEntry } from '../../../src/script-library/domain/history-entry.ts';

let root = '';
let history: RecordingHistory;

const entry = (at: string, note = ''): HistoryEntry => ({
  version: 1,
  at,
  client: 'cursor',
  tool: 'update',
  fromRevision: 'a',
  toRevision: 'b',
  note,
  changed: 1,
  diff: ['+ 0 reload'],
  before: { events: [], inputs: [], durationMs: 0 },
});

describe('createFileSystemHistory', () => {
  beforeEach(async () => {
    root = join(await mkdtemp(join(tmpdir(), 'history-')), 'recordings');
    await mkdir(join(root, 'a'), { recursive: true });
    history = createFileSystemHistory({ root });
  });

  afterEach(async () => {
    await rm(join(root, '..'), { recursive: true, force: true });
  });

  it('lists nothing for a recording without history', async () => {
    await expect(history.list('a')).resolves.toStrictEqual([]);
  });

  it('writes entries inside the recording folder and lists newest first', async () => {
    await history.add('a', entry('2026-12-09T10:00:00.000Z', 'first'));
    await history.add('a', entry('2026-12-09T10:05:00.000Z', 'second'));

    const listed = await history.list('a');

    expect(listed.map((stored) => stored.entry.note)).toStrictEqual([
      'second',
      'first',
    ]);
    expect(await readdir(join(root, 'a', 'history'))).toHaveLength(2);
  });

  it('keeps entries written in the same millisecond apart and in order', async () => {
    const at = '2026-12-09T10:00:00.000Z';
    for (let n = 0; n < 12; n += 1)
      await history.add('a', entry(at, String(n)));

    const notes = (await history.list('a')).map((stored) => stored.entry.note);

    expect(notes).toStrictEqual(
      Array.from({ length: 12 }, (_, n) => String(11 - n)),
    );
  });

  it('keeps the newest 20 entries', async () => {
    for (let n = 0; n < 23; n += 1) {
      const at = `2026-12-09T10:${String(n).padStart(2, '0')}:00.000Z`;
      await history.add('a', entry(at, String(n)));
    }

    const listed = await history.list('a');

    expect(listed).toHaveLength(20);
    expect(listed[0].entry.note).toBe('22');
    expect(listed[19].entry.note).toBe('3');
    expect(await readdir(join(root, 'a', 'history'))).toHaveLength(20);
  });

  it('skips a damaged entry when listing and still writes', async () => {
    await history.add('a', entry('2026-12-09T10:00:00.000Z', 'good'));
    await writeFile(
      join(root, 'a', 'history', '2099-damaged-001.json'),
      '{"ver',
    );
    await writeFile(
      join(root, 'a', 'history', '2098-wrong-001.json'),
      '{"version":9}',
    );

    await history.add('a', entry('2026-12-09T10:10:00.000Z', 'later'));

    const notes = (await history.list('a')).map((stored) => stored.entry.note);
    expect(notes).toStrictEqual(['later', 'good']);
  });

  it('names each entry by its file', async () => {
    await history.add('a', entry('2026-12-09T10:00:00.000Z'));

    const [stored] = await history.list('a');

    expect(stored.file).toMatch(/^2026-12-09T10-00-00-000Z-\d{3}\.json$/u);
  });

  it('refuses a slug that is not one safe path segment', async () => {
    await expect(history.list('../x')).rejects.toThrow(
      /Invalid recording slug/u,
    );
  });

  it('does not change how a recording is listed and moves with a rename', async () => {
    const library = createLibraryService({
      repository: createFileSystemRecordingRepository({ root }),
      renderScript: () => '// script\n',
      now: () => new Date('2026-12-09T10:00:00.000Z'),
    });
    await library.save(BASIC_RECORDING);
    await history.add('golden', entry('2026-12-09T10:00:00.000Z', 'kept'));
    await writeFile(join(root, 'golden', 'history', 'damaged-001.json'), '{');

    const listing = (await library.list()).filter(
      (one) => one.kind === 'valid',
    );
    await library.rename('golden', 'Golden two');

    expect(listing).toHaveLength(1);
    const moved = await history.list('golden-two');
    expect(moved.map((stored) => stored.entry.note)).toStrictEqual(['kept']);
  });
});
