import { readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ScriptFiles } from './inspect-launch.ts';

const STALE_AFTER_MS = 60 * 60 * 1000;
const INSPECTION_SCRIPT = /^inspect-[\w-]+\.mjs$/u;

/**
 * A script that outlived its run belongs to a process that was killed. One
 * younger than this may be running in another server process: it stays.
 */
async function isAbandoned(path: string, now: () => Date): Promise<boolean> {
  try {
    const { mtimeMs } = await stat(path);
    return now().getTime() - mtimeMs > STALE_AFTER_MS;
  } catch {
    return false;
  }
}

export function createNodeScriptFiles(now: () => Date): ScriptFiles {
  return {
    write: (path, text) => writeFile(path, text, { flag: 'wx' }),
    remove: (path) => rm(path, { force: true }),
    async removeStale(directory) {
      const names = await readdir(directory).catch(() => [] as string[]);
      for (const name of names.filter((entry) =>
        INSPECTION_SCRIPT.test(entry),
      )) {
        const path = join(directory, name);
        if (await isAbandoned(path, now)) await rm(path, { force: true });
      }
    },
  };
}
