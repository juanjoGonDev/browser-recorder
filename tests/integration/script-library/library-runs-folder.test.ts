import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFileSystemRecordingRepository } from '../../../src/script-library/adapters/file-system-recording-repository.ts';
import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';

const RUN_NAME = '2026-03-05T14-07-09-123Z';
const NOW = new Date('2026-03-04T05:06:07.000Z');

let root = '';
let service: ReturnType<typeof createLibraryService>;

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

async function seedRun(slug: string): Promise<string> {
  const folder = join(root, slug, 'runs', RUN_NAME);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'run.json'), '{"version":1}');
  await writeFile(join(folder, 'page-1.html'), '<html>evidence</html>');
  return join(root, slug, 'runs');
}

/** Every file under `runs/` with its content, so any touch shows up. */
async function snapshotOf(runs: string): Promise<Record<string, string>> {
  const entries = await readdir(runs, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile());
  const pairs = await Promise.all(
    files.map(async (entry) => {
      const path = join(entry.parentPath, entry.name);
      return [path.slice(runs.length), await readFile(path, 'utf8')] as const;
    }),
  );
  return Object.fromEntries(pairs);
}

describe('src/script-library/adapters/file-system-recording-repository.ts (runs folder)', () => {
  beforeEach(async () => {
    root = join(await mkdtemp(join(tmpdir(), 'library-runs-')), 'recordings');
    service = createLibraryService({
      repository: createFileSystemRecordingRepository({ root }),
      renderScript: (recording) => `// script for ${recording.slug}\n`,
      now: () => NOW,
    });
  });

  afterEach(async () => {
    await rm(join(root, '..'), { recursive: true, force: true });
  });

  it('lists a recording as valid whether runs/ holds run folders or is a stray file', async () => {
    await service.save({ ...BASIC_RECORDING, slug: 'with-runs', name: 'A' });
    await service.save({ ...BASIC_RECORDING, slug: 'stray', name: 'B' });
    await service.save({ ...BASIC_RECORDING, slug: 'plain', name: 'C' });
    await seedRun('with-runs');
    await writeFile(join(root, 'stray', 'runs'), 'not a folder');
    const listing = await service.list();
    expect(listing.map((entry) => entry.kind)).toStrictEqual([
      'valid',
      'valid',
      'valid',
    ]);
    expect(
      listing
        .map((entry) => (entry.kind === 'valid' ? entry.summary.slug : ''))
        .sort(),
    ).toStrictEqual(['plain', 'stray', 'with-runs']);
    expect(await readFile(join(root, 'stray', 'runs'), 'utf8')).toBe(
      'not a folder',
    );
  });

  it('never creates runs/ when a recording is created, renamed or regenerated', async () => {
    const draft = await service.createDraft('Login flow', null);
    expect(await exists(join(root, draft.slug, 'runs'))).toBe(false);
    await service.save({ ...BASIC_RECORDING, slug: 'golden' });
    await service.regenerateScript('golden');
    expect(await exists(join(root, 'golden', 'runs'))).toBe(false);
    const renamed = await service.rename('golden', 'Golden two');
    expect(renamed.slug).toBe('golden-two');
    expect(await readdir(join(root, 'golden-two'))).toStrictEqual([
      'recording.json',
      'script.mjs',
    ]);
  });

  it('leaves the run folders untouched when the browser is changed', async () => {
    await service.save(BASIC_RECORDING);
    const runs = await seedRun('golden');
    const before = await snapshotOf(runs);
    await service.changeBrowser('golden', BRAVE_CHOICE);
    expect((await service.load('golden')).browser).toStrictEqual(BRAVE_CHOICE);
    expect(Object.keys(before)).toHaveLength(2);
    expect(await snapshotOf(runs)).toStrictEqual(before);
  });

  it('leaves the run folders untouched when a certificate is assigned and unassigned', async () => {
    await service.save(BASIC_RECORDING);
    const runs = await seedRun('golden');
    const before = await snapshotOf(runs);
    await service.assignCertificate('golden', {
      id: 'c1',
      origins: ['https://a.test'],
    });
    expect((await service.load('golden')).certificate?.id).toBe('c1');
    expect(await snapshotOf(runs)).toStrictEqual(before);
    await service.assignCertificate('golden', null);
    expect((await service.load('golden')).certificate).toBeUndefined();
    expect(await snapshotOf(runs)).toStrictEqual(before);
  });
});
