import { randomBytes } from 'node:crypto';
import { chmod, mkdir, open, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

const FOLDER_MODE = 0o700;
const FILE_MODE = 0o600;
const MAX_RENAME_ATTEMPTS = 5;
const RENAME_BACKOFF_MS = 20;
const RANDOM_SUFFIX_BYTES = 4;
// Windows reports a file held by another process (antivirus, indexer) this way.
const RETRYABLE_CODES: ReadonlySet<unknown> = new Set(['EPERM', 'EBUSY']);

export interface PrivateHandle {
  writeFile(content: string): Promise<void>;
  sync(): Promise<void>;
  close(): Promise<void>;
}

export interface PrivateFs {
  mkdir(path: string, mode: number): Promise<unknown>;
  chmod(path: string, mode: number): Promise<void>;
  /** Opens a new file for writing and fails if it already exists (`wx`). */
  openExclusive(path: string, mode: number): Promise<PrivateHandle>;
  rename(from: string, to: string): Promise<void>;
  unlink(path: string): Promise<void>;
}

export interface PrivateWriteOptions {
  readonly fs?: PrivateFs;
  readonly sleep?: (ms: number) => Promise<void>;
}

const nodePrivateFs: PrivateFs = {
  mkdir: (path, mode) => mkdir(path, { recursive: true, mode }),
  chmod,
  openExclusive: (path, mode) => open(path, 'wx', mode),
  rename,
  unlink,
};

const sleepFor = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const isRetryable = (error: unknown): boolean =>
  error instanceof Error &&
  RETRYABLE_CODES.has((error as { code?: unknown }).code);

async function renameWithRetry(
  from: string,
  to: string,
  options: Required<PrivateWriteOptions>,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await options.fs.rename(from, to);
      return;
    } catch (error) {
      if (!isRetryable(error) || attempt >= MAX_RENAME_ATTEMPTS) throw error;
      await options.sleep(RENAME_BACKOFF_MS);
    }
  }
}

async function writeDurably(
  fs: PrivateFs,
  path: string,
  content: string,
): Promise<void> {
  const handle = await fs.openExclusive(path, FILE_MODE);
  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/**
 * Writes beside the target with owner-only permissions then renames over it, so
 * a crash leaves the old file or the new one, never a torn or world-readable
 * file. Windows relies on the per-user profile ACL instead of mode bits.
 */
export async function writePrivateFile(
  path: string,
  content: string,
  options: PrivateWriteOptions = {},
): Promise<void> {
  const resolved = {
    fs: options.fs ?? nodePrivateFs,
    sleep: options.sleep ?? sleepFor,
  };
  const folder = dirname(path);
  await resolved.fs.mkdir(folder, FOLDER_MODE);
  await resolved.fs.chmod(folder, FOLDER_MODE);
  const suffix = randomBytes(RANDOM_SUFFIX_BYTES).toString('hex');
  const tempPath = `${path}.${String(process.pid)}.${suffix}.tmp`;
  try {
    await writeDurably(resolved.fs, tempPath, content);
    await renameWithRetry(tempPath, path, resolved);
  } catch (error) {
    await resolved.fs.unlink(tempPath).catch(() => undefined);
    throw error;
  }
}
