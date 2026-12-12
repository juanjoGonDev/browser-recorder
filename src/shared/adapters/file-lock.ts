import { randomUUID } from 'node:crypto';
import { readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

export interface LockTiming {
  /** The first wait; each next one doubles, up to `MAX_RETRY_MS`. */
  readonly retryMs: number;
  /** Longer than any read and write: past it the holder died holding it. */
  readonly staleMs: number;
  readonly timeoutMs: number;
}

const MAX_RETRY_MS = 200;
const DEFAULT_TIMING: LockTiming = {
  retryMs: 10,
  staleMs: 5000,
  timeoutMs: 10_000,
};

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
 * Runs `work` while this process holds `lock`, a file beside the file it
 * guards. The TUI and the MCP server are separate processes that both
 * rewrite the same files: without it, one could undo the other's write.
 */
export async function withFileLock<T>(
  lock: string,
  timing: Partial<LockTiming> | undefined,
  work: () => Promise<T>,
): Promise<T> {
  const token = randomUUID();
  await acquire(lock, token, { ...DEFAULT_TIMING, ...timing });
  try {
    return await work();
  } finally {
    await release(lock, token);
  }
}
