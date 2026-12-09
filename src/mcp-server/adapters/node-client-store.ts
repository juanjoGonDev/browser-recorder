import { mkdir, open, readFile, stat, unlink } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { join } from 'node:path';

import type { ClientStore } from '../application/ports/mcp-storage.ts';
import {
  parseClients,
  serializeClients,
  type McpClient,
} from '../domain/client-permissions.ts';

export interface NodeClientStoreOptions {
  /** `<app data>/mcp`, created on the first write. */
  readonly folder: string;
  /** Temp file plus rename, so a reader never sees half a file. */
  readonly atomicWrite: (path: string, content: string) => Promise<void>;
}

const FILE_NAME = 'clients.json';
const LOCK_SUFFIX = '.lock';
const LOCK_RETRY_MS = 10;
/** Longer than any read and write: past it the holder died holding it. */
const STALE_LOCK_MS = 5000;
const LOCK_TIMEOUT_MS = 10_000;

function codeOf(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}

function isMissing(error: unknown): boolean {
  return codeOf(error) === 'ENOENT';
}

async function isStale(lock: string): Promise<boolean> {
  const info = await stat(lock).catch(() => null);
  return info !== null && Date.now() - info.mtimeMs > STALE_LOCK_MS;
}

/**
 * The server and the TUI are separate processes that both rewrite the file:
 * without this, one could put back a grant the other just revoked.
 */
async function withLock<T>(lock: string, work: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    const handle = await open(lock, 'wx').catch((error: unknown) => {
      if (codeOf(error) !== 'EEXIST') throw error;
      return null;
    });
    if (handle !== null) {
      await handle.close();
      try {
        return await work();
      } finally {
        await unlink(lock).catch(() => undefined);
      }
    }
    if (await isStale(lock)) await unlink(lock).catch(() => undefined);
    else if (Date.now() > deadline) throw new Error(`${lock} stays locked.`);
    else await sleep(LOCK_RETRY_MS);
  }
}

/**
 * The grants in `clients.json`. A missing or damaged file holds no client,
 * which denies everything; a file that cannot be read at all rejects.
 */
export function createNodeClientStore(
  options: NodeClientStoreOptions,
): ClientStore {
  const file = join(options.folder, FILE_NAME);
  // The lock file orders processes; the queue spares a process from
  // polling its own lock.
  let queue: Promise<unknown> = Promise.resolve();

  const read = async (): Promise<readonly McpClient[]> => {
    const text = await readFile(file, 'utf8').catch((error: unknown) => {
      if (isMissing(error)) return null;
      throw error;
    });
    if (text === null) return [];
    try {
      return parseClients(JSON.parse(text));
    } catch {
      return [];
    }
  };

  const write = async (
    change: (clients: readonly McpClient[]) => readonly McpClient[],
  ): Promise<readonly McpClient[]> => {
    await mkdir(options.folder, { recursive: true });
    return withLock(`${file}${LOCK_SUFFIX}`, async () => {
      const changed = change(await read());
      await options.atomicWrite(file, serializeClients(changed));
      return changed;
    });
  };

  return {
    read,
    update: (change) => {
      const next = queue.then(() => write(change));
      queue = next.catch(() => undefined);
      return next;
    },
  };
}
