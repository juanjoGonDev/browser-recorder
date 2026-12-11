import {
  existsSync,
  mkdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createNodeScriptFiles } from '../../../src/composition/node-script-files.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const HOUR_MS = 60 * 60 * 1000;
const NOW = new Date('2026-12-11T12:00:00.000Z');

describe('src/composition/node-script-files.ts', () => {
  let folder: string;

  beforeEach(() => {
    folder = createScratchDir('script-files-');
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  function touch(name: string, ageMs: number): string {
    const file = path.join(folder, name);
    writeFileSync(file, 'x');
    const at = new Date(NOW.getTime() - ageMs);
    utimesSync(file, at, at);
    return file;
  }

  it('writes a script and removes it, also when it is already gone', async () => {
    const files = createNodeScriptFiles(() => NOW);
    const file = path.join(folder, 'inspect-a.mjs');

    await files.write(file, 'console.log(1);');
    expect(existsSync(file)).toBe(true);

    await files.remove(file);
    await files.remove(file);
    expect(existsSync(file)).toBe(false);
  });

  it('sweeps only inspection scripts that are old enough to be abandoned', async () => {
    const stale = touch('inspect-old.mjs', 2 * HOUR_MS);
    const fresh = touch('inspect-new.mjs', 60_000);
    const script = touch('script.mjs', 5 * HOUR_MS);
    const other = touch('inspect-notes.txt', 5 * HOUR_MS);

    await createNodeScriptFiles(() => NOW).removeStale(folder);

    expect(existsSync(stale)).toBe(false);
    expect(existsSync(fresh)).toBe(true);
    expect(existsSync(script)).toBe(true);
    expect(existsSync(other)).toBe(true);
  });

  it('sweeps nothing when the folder does not exist', async () => {
    const missing = path.join(folder, 'nothing', 'here');
    mkdirSync(folder, { recursive: true });

    await expect(
      createNodeScriptFiles(() => NOW).removeStale(missing),
    ).resolves.toBeUndefined();
  });
});
