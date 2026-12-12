import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { atomicWriteFile } from '../../../src/script-library/adapters/atomic-write-file.ts';
import { createFileSystemRecordingRepository } from '../../../src/script-library/adapters/file-system-recording-repository.ts';
import { createNodeRunLogStore } from '../../../src/replay-run-log/adapters/node-run-log-store.ts';

const NAME = '2026-03-05T14-07-09-123Z';

describe('src/replay-run-log/adapters/node-run-log-store.ts', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'run-log-store-'));
    mkdirSync(path.join(root, 'demo'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const store = () =>
    createNodeRunLogStore({
      runsPathOf: (slug) =>
        createFileSystemRecordingRepository({ root }).runsPath(slug),
      atomicWrite: atomicWriteFile,
    });

  it('makes runs/ and a folder under the recording, once each', async () => {
    const runs = store();
    await runs.makeRunsDirectory('demo');
    await runs.makeRunsDirectory('demo');
    expect(await runs.makeFolder('demo', NAME)).toBe(true);
    expect(readdirSync(path.join(root, 'demo', 'runs'))).toStrictEqual([NAME]);
    expect(runs.folderPath('demo', NAME)).toBe(
      path.join(root, 'demo', 'runs', NAME),
    );
  });

  it('answers false for a folder that exists and leaves it alone', async () => {
    const runs = store();
    await runs.makeRunsDirectory('demo');
    await runs.makeFolder('demo', NAME);
    writeFileSync(path.join(root, 'demo', 'runs', NAME, 'marker.txt'), 'kept');
    expect(await runs.makeFolder('demo', NAME)).toBe(false);
    expect(
      readFileSync(path.join(root, 'demo', 'runs', NAME, 'marker.txt'), 'utf8'),
    ).toBe('kept');
  });

  it('writes run.json atomically and leaves no temporary file', async () => {
    const runs = store();
    await runs.makeRunsDirectory('demo');
    await runs.makeFolder('demo', NAME);
    await runs.writeRunJson('demo', NAME, '{"version":1}\n');
    expect(readdirSync(path.join(root, 'demo', 'runs', NAME))).toStrictEqual([
      'run.json',
    ]);
    expect(
      readFileSync(path.join(root, 'demo', 'runs', NAME, 'run.json'), 'utf8'),
    ).toBe('{"version":1}\n');
    await runs.writeRunJson('demo', NAME, '{"version":2}\n');
    expect(
      readFileSync(path.join(root, 'demo', 'runs', NAME, 'run.json'), 'utf8'),
    ).toBe('{"version":2}\n');
  });

  it('does not recreate a recording that vanished', async () => {
    const runs = store();
    await runs.makeRunsDirectory('demo');
    await runs.makeFolder('demo', NAME);
    rmSync(path.join(root, 'demo'), { recursive: true });
    await expect(runs.writeRunJson('demo', NAME, '{}')).rejects.toThrow();
    await expect(
      runs.makeFolder('demo', '2026-03-05T14-07-10-000Z'),
    ).rejects.toThrow();
    expect(existsSync(path.join(root, 'demo'))).toBe(false);
  });

  it('refuses to make runs/ for a recording that does not exist', async () => {
    await expect(store().makeRunsDirectory('ghost')).rejects.toThrow();
    expect(existsSync(path.join(root, 'ghost'))).toBe(false);
  });

  it('lists only folders and removes only run folders', async () => {
    const runs = store();
    await runs.makeRunsDirectory('demo');
    await runs.makeFolder('demo', NAME);
    writeFileSync(path.join(root, 'demo', 'runs', 'notes.txt'), 'mine');
    expect(await runs.listFolders('demo')).toStrictEqual([NAME]);
    await runs.removeFolder('demo', 'notes.txt');
    expect(existsSync(path.join(root, 'demo', 'runs', 'notes.txt'))).toBe(true);
    await runs.removeFolder('demo', NAME);
    expect(existsSync(path.join(root, 'demo', 'runs', NAME))).toBe(false);
  });

  it('reads back run.json, and nothing for a run without one', async () => {
    const runs = store();
    await runs.makeRunsDirectory('demo');
    await runs.makeFolder('demo', NAME);
    expect(await runs.readRunJson('demo', NAME)).toBeNull();
    await runs.writeRunJson('demo', NAME, '{"version":1}\n');
    expect(await runs.readRunJson('demo', NAME)).toBe('{"version":1}\n');
    await expect(runs.readRunJson('demo', '../x')).rejects.toThrow(
      /path segment/u,
    );
  });

  it('lists nothing for a recording without runs', async () => {
    expect(await store().listFolders('demo')).toStrictEqual([]);
  });

  it('rejects a slug or name that is not one path segment', async () => {
    const runs = store();
    await expect(runs.makeRunsDirectory('../demo')).rejects.toThrow(
      /path segment/u,
    );
    await expect(runs.makeFolder('demo', '../x')).rejects.toThrow(
      /path segment/u,
    );
    await expect(runs.makeFolder('demo', 'a/b')).rejects.toThrow(
      /path segment/u,
    );
  });
});
