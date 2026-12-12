import { mkdir, readdir, readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { RecordingHistory } from '../application/ports/recording-history.ts';
import {
  HISTORY_KEEP,
  parseHistoryEntry,
  type HistoryEntry,
  type StoredEntry,
} from '../domain/history-entry.ts';
import { isValidSlug } from '../domain/slugify.ts';
import { atomicWriteFile } from './atomic-write-file.ts';
import { resolveInsideRoot } from './resolve-inside-root.ts';

const HISTORY_FOLDER = 'history';
const JSON_INDENT = 2;
const SEQUENCE_DIGITS = 3;
const MAX_SEQUENCE = 999;

export interface FileSystemHistoryOptions {
  /** The recordings root: entries go to `<root>/<slug>/history/`. */
  readonly root: string;
}

function isMissing(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'ENOENT';
}

function fileNameOf(at: string, sequence: number): string {
  const stamp = at.replaceAll(/[:.]/gu, '-');
  return `${stamp}-${String(sequence).padStart(SEQUENCE_DIGITS, '0')}.json`;
}

async function readEntry(path: string): Promise<HistoryEntry | null> {
  try {
    return parseHistoryEntry(JSON.parse(await readFile(path, 'utf8')));
  } catch {
    return null;
  }
}

function folderOf(root: string, slug: string): string {
  if (!isValidSlug(slug)) {
    throw new Error(`Invalid recording slug: ${JSON.stringify(slug)}.`);
  }
  return resolveInsideRoot(root, slug, HISTORY_FOLDER);
}

/** Entry file names, newest first. */
async function namesIn(folder: string): Promise<readonly string[]> {
  const found = await readdir(folder).catch((error: unknown) => {
    if (isMissing(error)) return [];
    throw error;
  });
  return found
    .filter((name) => name.endsWith('.json'))
    .sort()
    .reverse();
}

async function listIn(folder: string): Promise<readonly StoredEntry[]> {
  const stored: StoredEntry[] = [];
  for (const file of await namesIn(folder)) {
    const entry = await readEntry(resolveInsideRoot(folder, file));
    if (entry !== null) stored.push({ file, entry });
  }
  return stored;
}

/** Everything but the newest `HISTORY_KEEP` readable entries goes. */
async function prune(folder: string): Promise<void> {
  const kept = new Set(
    (await listIn(folder)).slice(0, HISTORY_KEEP).map((one) => one.file),
  );
  for (const file of await namesIn(folder)) {
    if (!kept.has(file)) {
      await unlink(resolveInsideRoot(folder, file)).catch(() => undefined);
    }
  }
}

async function addTo(folder: string, entry: HistoryEntry): Promise<void> {
  await mkdir(folder, { recursive: true });
  const taken = new Set(await namesIn(folder));
  let sequence = 1;
  while (taken.has(fileNameOf(entry.at, sequence)) && sequence < MAX_SEQUENCE) {
    sequence += 1;
  }
  const target = resolveInsideRoot(folder, fileNameOf(entry.at, sequence));
  await atomicWriteFile(target, JSON.stringify(entry, null, JSON_INDENT));
  await prune(folder);
}

/** Entries as files in the recording's own gitignored folder. */
export function createFileSystemHistory(
  options: FileSystemHistoryOptions,
): RecordingHistory {
  const root = resolve(options.root);
  return {
    add: async (slug, entry) => addTo(folderOf(root, slug), entry),
    list: async (slug) => listIn(folderOf(root, slug)),
  };
}
