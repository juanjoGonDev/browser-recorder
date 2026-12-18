import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { ClientStore } from '../application/ports/mcp-storage.ts';
import {
  readClientsFile,
  serializeClients,
  type McpClient,
  type StoredClients,
} from '../domain/client-permissions.ts';

export interface LockTiming {
  /** The first wait; each next one doubles, up to `MAX_RETRY_MS`. */
  readonly retryMs: number;
  /** Longer than any read and write: past it the holder died holding it. */
  readonly staleMs: number;
  readonly timeoutMs: number;
}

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
const MAX_RETRY_MS = 200;
const DEFAULT_TIMING: LockTiming = {
  retryMs: 10,
  staleMs: 5000,
  timeoutMs: 10_000,
};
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

async function tryCreate(lock: string, token: string): Promise<boolean> {
  return writeFile(lock, token, { flag: 'wx' }).then(
    () => true,
    (error: unknown) => {
      if (codeOf(error) === 'EEXIST') return false;
      throw error;
    },
  );
}

/**
 * Moves a dead holder's lock out of the way. The rename is atomic, so of
 * two processes only one moves it; one that moved a lock created since it
 * looked, which holds another token, puts it back.
 * ponytail: a third process that locks in the instant before the put-back
 * loses its lock file; that needs two takeovers of one dead lock at once.
 */
async function takeOver(lock: string, staleMs: number): Promise<void> {
  const info = await stat(lock).catch(() => null);
  if (info === null || Date.now() - info.mtimeMs <= staleMs) return;
  const judged = await readText(lock).catch(() => null);
  const moved = `${lock}.${randomUUID()}`;
  if (
    !(await rename(lock, moved).then(
      () => true,
      () => false,
    ))
  )
    return;
  const found = await readText(moved).catch(() => null);
  if (found !== judged) await rename(moved, lock).catch(() => undefined);
  else await unlink(moved).catch(() => undefined);
}

async function acquire(
  lock: string,
  token: string,
  timing: LockTiming,
): Promise<void> {
  const deadline = Date.now() + timing.timeoutMs;
  for (let wait = timing.retryMs; ; wait = Math.min(wait * 2, MAX_RETRY_MS)) {
    if (await tryCreate(lock, token)) return;
    await takeOver(lock, timing.staleMs);
    if (Date.now() >= deadline) {
      throw new Error(`${lock} is locked by another browser-recorder process.`);
    }
    await sleep(wait);
  }
}

/** A lock taken over meanwhile belongs to its new holder: leave it be. */
async function release(lock: string, token: string): Promise<void> {
  const holder = await readText(lock).catch(() => null);
  if (holder === token) await unlink(lock).catch(() => undefined);
}

/**
 * The server and the TUI are separate processes that both rewrite the file:
 * without this, one could put back a grant the other just revoked.
 */
async function withLock<T>(
  lock: string,
  timing: LockTiming,
  work: () => Promise<T>,
): Promise<T> {
  const token = randomUUID();
  await acquire(lock, token, timing);
  try {
    return await work();
  } finally {
    await release(lock, token);
  }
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
  const timing = { ...DEFAULT_TIMING, ...options.lockTiming };
  // The lock file orders processes; the queue spares a process from
  // polling its own lock.
  let queue: Promise<unknown> = Promise.resolve();

  const write = async (
    change: (clients: readonly McpClient[]) => readonly McpClient[],
  ): Promise<readonly McpClient[]> => {
    await mkdir(options.folder, { recursive: true });
    return withLock(`${file}${LOCK_SUFFIX}`, timing, async () => {
      const changed = change(await clientsToChange(file));
      await options.atomicWrite(file, serializeClients(changed));
      return changed;
    });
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
