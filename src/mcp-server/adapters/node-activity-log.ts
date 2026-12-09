import { appendFile, mkdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { ActivityLog } from '../application/ports/mcp-storage.ts';
import {
  parseEntries,
  serializeEntry,
  type ActivityEntry,
} from '../domain/activity-entry.ts';

export interface NodeActivityLogOptions {
  /** `<app data>/mcp`, created on the first call. */
  readonly folder: string;
  readonly atomicWrite: (path: string, content: string) => Promise<void>;
  /** Past this size the file is cut down to the newest entries. */
  readonly maxBytes?: number;
  readonly keptEntries?: number;
}

const FILE_NAME = 'activity.jsonl';
const DEFAULT_MAX_BYTES = 128 * 1024;
const DEFAULT_KEPT_ENTRIES = 200;

function isMissing(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'ENOENT';
}

/** One JSON line per tool call, bounded so it never grows without end. */
export function createNodeActivityLog(
  options: NodeActivityLogOptions,
): ActivityLog {
  const file = join(options.folder, FILE_NAME);
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const keptEntries = options.keptEntries ?? DEFAULT_KEPT_ENTRIES;
  let queue: Promise<unknown> = Promise.resolve();

  const readText = (): Promise<string> =>
    readFile(file, 'utf8').catch((error: unknown) => {
      if (isMissing(error)) return '';
      throw error;
    });

  // ponytail: no cross-process lock here: an entry another server appends
  // between this read and the rename is lost. It is a log, not the grants.
  const trimIfLarge = async (): Promise<void> => {
    if ((await stat(file)).size <= maxBytes) return;
    const kept = parseEntries(await readText(), keptEntries);
    const text = kept.map((entry) => `${serializeEntry(entry)}\n`).join('');
    await options.atomicWrite(file, text);
  };

  const write = async (entry: ActivityEntry): Promise<void> => {
    await mkdir(options.folder, { recursive: true });
    await appendFile(file, `${serializeEntry(entry)}\n`);
    await trimIfLarge();
  };

  return {
    append: (entry) => {
      const next = queue.then(() => write(entry));
      queue = next.catch(() => undefined);
      return next;
    },
    recent: async (limit) => parseEntries(await readText(), limit),
  };
}
