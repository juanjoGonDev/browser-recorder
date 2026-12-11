import { open } from 'node:fs/promises';
import type { CertificateFileReader } from '../application/ports/certificate-file-reader.ts';
import { MAX_CERTIFICATE_FILE_BYTES } from '../domain/file-limits.ts';
import { VaultFailure } from '../domain/vault-errors.ts';

const MISSING_CODES: ReadonlySet<unknown> = new Set([
  'ENOENT',
  'ENOTDIR',
  'EISDIR',
]);

function toFailure(error: unknown): VaultFailure {
  if (error instanceof VaultFailure) return error;
  const code = (error as { code?: unknown } | null)?.code;
  return new VaultFailure({
    kind: MISSING_CODES.has(code) ? 'file-missing' : 'file-denied',
  });
}

async function readBounded(path: string): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const { size } = await handle.stat();
    if (size > MAX_CERTIFICATE_FILE_BYTES) {
      throw new VaultFailure({ kind: 'file-too-large' });
    }
    // One byte of headroom detects a file that grew after the size check.
    const buffer = Buffer.alloc(MAX_CERTIFICATE_FILE_BYTES + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > MAX_CERTIFICATE_FILE_BYTES) {
      throw new VaultFailure({ kind: 'file-too-large' });
    }
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** Reads the user's file; only the first 1 MiB + 1 byte are ever read. */
export function createNodeCertificateFileReader(): CertificateFileReader {
  return {
    async read(path) {
      try {
        return (await readBounded(path)).toString('base64');
      } catch (error) {
        throw toFailure(error);
      }
    },
  };
}
