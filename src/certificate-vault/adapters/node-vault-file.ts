import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { VaultFile } from '../application/ports/vault-file.ts';
import { writePrivateFile } from './write-private-file.ts';

const VAULT_FILE_NAME = 'vault.json';

const isMissing = (error: unknown): boolean =>
  error instanceof Error && (error as { code?: unknown }).code === 'ENOENT';

/** One private text file: read as text, written 0600 and atomically. */
export function createNodeTextFile(path: string): VaultFile {
  return {
    async read() {
      try {
        return await readFile(path, 'utf8');
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    write: (text) => writePrivateFile(path, text),
    async remove() {
      try {
        await unlink(path);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    },
  };
}

/** `<folder>/vault.json`. */
export function createNodeVaultFile(folder: string): VaultFile {
  return createNodeTextFile(join(folder, VAULT_FILE_NAME));
}
