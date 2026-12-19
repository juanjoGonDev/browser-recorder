import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { BROWSER_DIRECTORY_REMOVAL } from '../../shared/domain/browser-directory-removal.ts';
import type { RunLogStore } from '../application/ports/run-log-store.ts';
import { isRunFolderName } from '../domain/run-folder-name.ts';
import { RUN_FILE_NAME } from '../domain/run-log.ts';

const SEGMENT = /^[^/\\\0]+$/u;

export interface NodeRunLogStoreOptions {
  /** The `runs/` folder of a recording, as the library defines it. */
  readonly runsPathOf: (slug: string) => string;
  /** Temp file plus rename; composition passes the library's writer in. */
  readonly atomicWrite: (path: string, content: string) => Promise<void>;
}

function segment(value: string): string {
  if (value === '.' || value === '..' || !SEGMENT.test(value)) {
    throw new Error('A slug and a run folder name are one path segment.');
  }
  return value;
}

function isCode(error: unknown, code: string): boolean {
  return (error as { code?: unknown } | null)?.code === code;
}

export function createNodeRunLogStore(
  options: NodeRunLogStoreOptions,
): RunLogStore {
  return new NodeRunLogStore(options);
}

class NodeRunLogStore implements RunLogStore {
  private readonly runsPathOf: NodeRunLogStoreOptions['runsPathOf'];
  private readonly atomicWrite: NodeRunLogStoreOptions['atomicWrite'];

  constructor(options: NodeRunLogStoreOptions) {
    this.runsPathOf = options.runsPathOf;
    this.atomicWrite = options.atomicWrite;
  }

  folderPath = (slug: string, name: string): string =>
    join(this.runsPath(slug), segment(name));

  async makeRunsDirectory(slug: string): Promise<void> {
    // Not recursive: a recording deleted meanwhile stays deleted.
    await mkdir(this.runsPath(slug)).catch((error: unknown) => {
      if (!isCode(error, 'EEXIST')) throw error;
    });
  }

  async makeFolder(slug: string, name: string): Promise<boolean> {
    try {
      await mkdir(this.folderPath(slug, name));
      return true;
    } catch (error) {
      if (isCode(error, 'EEXIST')) return false;
      throw error;
    }
  }

  async writeRunJson(slug: string, name: string, json: string): Promise<void> {
    await this.atomicWrite(
      join(this.folderPath(slug, name), RUN_FILE_NAME),
      json,
    );
  }

  async readRunJson(slug: string, name: string): Promise<string | null> {
    const file = join(this.folderPath(slug, name), RUN_FILE_NAME);
    return readFile(file, 'utf8').catch((error: unknown) => {
      if (isCode(error, 'ENOENT')) return null;
      throw error;
    });
  }

  async listFolders(slug: string): Promise<readonly string[]> {
    const entries = await readdir(this.runsPath(slug), {
      withFileTypes: true,
    }).catch((error: unknown) => {
      if (isCode(error, 'ENOENT')) return [];
      throw error;
    });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  }

  async removeFolder(slug: string, name: string): Promise<void> {
    // Only what this feature made is ever removed.
    if (!isRunFolderName(name)) return;
    await rm(this.folderPath(slug, name), BROWSER_DIRECTORY_REMOVAL);
  }

  private runsPath(slug: string): string {
    return this.runsPathOf(segment(slug));
  }
}
