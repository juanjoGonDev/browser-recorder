import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { VaultFile } from '../application/ports/vault-file.ts';
import { writePrivateFile } from './write-private-file.ts';

const VAULT_FILE_NAME = 'vault.json';

const isMissing = (error: unknown): boolean =>
  error instanceof Error && (error as { code?: unknown }).code === 'ENOENT';

/** `<folder>/vault.json`, read as text, written privately and atomically. */
export function createNodeVaultFile(folder: string): VaultFile {
  const path = join(folder, VAULT_FILE_NAME);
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
