import { chmodSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createNodeTextFile,
  createNodeVaultFile,
} from '../../../src/certificate-vault/adapters/node-vault-file.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const isPosix = process.platform !== 'win32';
const modeOf = (path: string): string =>
  (statSync(path).mode & 0o777).toString(8);

describe('src/certificate-vault/adapters/node-vault-file.ts', () => {
  it('reads a missing vault as null', async () => {
    const folder = join(createScratchDir('vault-file-'), 'certificates');

    expect(await createNodeVaultFile(folder).read()).toBeNull();
  });

  it('writes and reads back text, replacing it atomically', async () => {
    const folder = join(createScratchDir('vault-file-'), 'certificates');
    const file = createNodeVaultFile(folder);

    await file.write('first');
    await file.write('second');

    expect(await file.read()).toBe('second');
    expect(readdirSync(folder)).toEqual(['vault.json']);
  });

  it.skipIf(!isPosix)('creates the folder 0700 and the file 0600', async () => {
    const folder = join(createScratchDir('vault-file-'), 'certificates');

    await createNodeVaultFile(folder).write('secret');

    expect(modeOf(folder)).toBe('700');
    expect(modeOf(join(folder, 'vault.json'))).toBe('600');
  });

  it.skipIf(!isPosix)('tightens a pre-existing wider folder', async () => {
    const root = createScratchDir('vault-file-');
    const folder = join(root, 'certificates');
    mkdirSync(folder);
    chmodSync(folder, 0o755);

    await createNodeVaultFile(folder).write('secret');

    expect(modeOf(folder)).toBe('700');
  });

  it('removes the file, and removing a missing file is not an error', async () => {
    const folder = join(createScratchDir('vault-file-'), 'certificates');
    const file = createNodeVaultFile(folder);
    await file.write('x');

    await file.remove();
    await file.remove();

    expect(await file.read()).toBeNull();
  });

  it('serves any private text file by path, such as the DPAPI blob', async () => {
    const folder = join(createScratchDir('vault-file-'), 'certificates');
    const blob = createNodeTextFile(join(folder, 'master-key.dpapi'));

    await blob.write('wrapped');

    expect(await blob.read()).toBe('wrapped');
    expect(readdirSync(folder)).toEqual(['master-key.dpapi']);
  });
});
