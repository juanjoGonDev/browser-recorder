import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createNodeCertificateFileReader } from '../../../src/certificate-vault/adapters/node-certificate-file-reader.ts';
import { MAX_CERTIFICATE_FILE_BYTES } from '../../../src/certificate-vault/domain/file-limits.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const reader = createNodeCertificateFileReader();
const canDeny = process.platform !== 'win32' && process.getuid?.() !== 0;

const failureKindOf = async (path: string): Promise<unknown> => {
  try {
    await reader.read(path);
  } catch (error) {
    return (error as { failure?: { kind: string } }).failure?.kind;
  }
  return undefined;
};

describe('src/certificate-vault/adapters/node-certificate-file-reader.ts', () => {
  it('reads a real certificate file as base64', async () => {
    const path = resolve(
      import.meta.dirname,
      '../../fixtures/certificates/client-modern.p12',
    );

    expect(await reader.read(path)).toBe(readFileSync(path).toString('base64'));
  });

  it('reports a missing file and a directory as file-missing', async () => {
    const folder = createScratchDir('cert-reader-');

    expect(await failureKindOf(join(folder, 'nope.p12'))).toBe('file-missing');
    expect(await failureKindOf(folder)).toBe('file-missing');
  });

  it.skipIf(!canDeny)('reports an unreadable file as file-denied', async () => {
    const path = join(createScratchDir('cert-reader-'), 'locked.p12');
    writeFileSync(path, 'data');
    chmodSync(path, 0o000);

    expect(await failureKindOf(path)).toBe('file-denied');
  });

  it('accepts exactly 1 MiB and refuses one byte more', async () => {
    const folder = createScratchDir('cert-reader-');
    mkdirSync(folder, { recursive: true });
    const exact = join(folder, 'exact.p12');
    const over = join(folder, 'over.p12');
    writeFileSync(exact, Buffer.alloc(MAX_CERTIFICATE_FILE_BYTES));
    writeFileSync(over, Buffer.alloc(MAX_CERTIFICATE_FILE_BYTES + 1));

    expect(await failureKindOf(exact)).toBeUndefined();
    expect(await failureKindOf(over)).toBe('file-too-large');
  });
});
