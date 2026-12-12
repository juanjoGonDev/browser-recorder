import { mkdir, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

import {
  withFileLock,
  type LockTiming,
} from '../../shared/adapters/file-lock.ts';
import type { ClientStore } from '../application/ports/mcp-storage.ts';
import {
  readClientsFile,
  serializeClients,
  type McpClient,
  type StoredClients,
} from '../domain/client-permissions.ts';

export interface NodeClientStoreOptions {
  /** `<app data>/mcp`, created on the first write. */
  readonly folder: string;
  /** Temp file plus rename, so a reader never sees half a file. */
  readonly atomicWrite: (path: string, content: string) => Promise<void>;
  readonly lockTiming?: Partial<LockTiming>;
}

const FILE_NAME = 'clients.json';
const LOCK_SUFFIX = '.lock';
const DAMAGED_SUFFIX = '.damaged-';
const NEWER_FILE =
  'was written by a newer version of browser-recorder: update browser-recorder to change MCP permissions.';

function codeOf(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}

/** `null` when there is no file; any other failure rejects. */
async function readText(path: string): Promise<string | null> {
  return readFile(path, 'utf8').catch((error: unknown) => {
    if (codeOf(error) === 'ENOENT') return null;
    throw error;
  });
}

async function readStored(file: string): Promise<StoredClients> {
  const text = await readText(file);
  return text === null
    ? { kind: 'clients', clients: [] }
    : readClientsFile(text);
}

/** Never overwrite what could not be understood: keep it beside the new file. */
async function clientsToChange(file: string): Promise<readonly McpClient[]> {
  const stored = await readStored(file);
  if (stored.kind === 'clients') return stored.clients;
  if (stored.kind === 'newer') throw new Error(`${file} ${NEWER_FILE}`);
  const stamp = new Date().toISOString().replaceAll(':', '-');
  await rename(file, `${file}${DAMAGED_SUFFIX}${stamp}`);
  return [];
}

/**
 * The grants in `clients.json`. A missing, damaged or newer file holds no
 * client, which denies everything; a file that cannot be read rejects.
 */
export function createNodeClientStore(
  options: NodeClientStoreOptions,
): ClientStore {
  const file = join(options.folder, FILE_NAME);
  // The lock file orders processes; the queue spares a process from
  // polling its own lock.
  let queue: Promise<unknown> = Promise.resolve();

  const write = async (
    change: (clients: readonly McpClient[]) => readonly McpClient[],
  ): Promise<readonly McpClient[]> => {
    await mkdir(options.folder, { recursive: true });
    return withFileLock(
      `${file}${LOCK_SUFFIX}`,
      options.lockTiming,
      async () => {
        const changed = change(await clientsToChange(file));
        await options.atomicWrite(file, serializeClients(changed));
        return changed;
      },
    );
  };

  return {
    read: async () => {
      const stored = await readStored(file);
      return stored.kind === 'clients' ? stored.clients : [];
    },
    update: (change) => {
      const next = queue.then(() => write(change));
      queue = next.catch(() => undefined);
      return next;
    },
  };
}
