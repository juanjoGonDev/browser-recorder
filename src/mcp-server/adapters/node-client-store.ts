import { mkdir, readFile } from 'node:fs/promises';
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

function isMissing(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'ENOENT';
}

/**
 * The grants in `clients.json`. A missing or damaged file holds no client,
 * which denies everything; a file that cannot be read at all rejects.
 */
export function createNodeClientStore(
  options: NodeClientStoreOptions,
): ClientStore {
  const file = join(options.folder, FILE_NAME);
  // ponytail: one queue per process; the server and the TUI can still race
  // between their read and write. Add a lock file if that is ever seen.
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
    const changed = change(await read());
    await mkdir(options.folder, { recursive: true });
    await options.atomicWrite(file, serializeClients(changed));
    return changed;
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
