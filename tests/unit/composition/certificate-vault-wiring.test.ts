import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MasterKeyStore } from '../../../src/certificate-vault/application/ports/master-key-store.ts';
import {
  createCertificateWiring,
  createKeyStoreFor,
} from '../../../src/composition/certificate-vault-wiring.ts';
import { createFakeCommandRunner } from '../../support/fake-command-runner.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const ENVIRONMENT = Object.fromEntries([['SystemRoot', 'C:\\Windows']]);

async function firstCommandOf(
  platform: string,
  vaultFolder = '/app/certificates',
): Promise<string | undefined> {
  const runner = createFakeCommandRunner([{ kind: 'missing' }]);
  const store = createKeyStoreFor({
    platform,
    runner,
    environment: ENVIRONMENT,
    vaultFolder,
  });
  await store.load().catch(() => undefined);
  return runner.requests[0]?.command;
}

const FORBID = 'BROWSER_RECORDER_FORBID_REAL_KEYSTORE';
const ALLOW = 'BROWSER_RECORDER_REAL_KEYSTORE_TESTS';

describe('src/composition/certificate-vault-wiring.ts', () => {
  it('refuses the real keystore when a test forbids it, without running a command', async () => {
    const runner = createFakeCommandRunner([]);
    const store = createKeyStoreFor({
      platform: 'darwin',
      runner,
      environment: { [FORBID]: '1' },
      vaultFolder: '/app/certificates',
    });
    await expect(store.load()).rejects.toThrow(/real keystore/u);
    await expect(store.save(new Uint8Array(32))).rejects.toThrow(
      /real keystore/u,
    );
    expect(runner.requests).toHaveLength(0);
  });

  it('allows the real keystore when the opt-in variable is set as well', async () => {
    const runner = createFakeCommandRunner([{ kind: 'missing' }]);
    const store = createKeyStoreFor({
      platform: 'darwin',
      runner,
      environment: { [FORBID]: '1', [ALLOW]: '1' },
      vaultFolder: '/app/certificates',
    });
    await store.load().catch(() => undefined);
    expect(runner.requests).toHaveLength(1);
  });

  it.skipIf(process.env[ALLOW] === '1')(
    'is forbidden by the test configuration itself, so spawned CLIs inherit it',
    async () => {
      const runner = createFakeCommandRunner([]);
      const store = createKeyStoreFor({
        platform: process.platform,
        runner,
        environment: process.env,
        vaultFolder: '/app/certificates',
      });
      await expect(store.load()).rejects.toThrow(/real keystore/u);
      expect(runner.requests).toHaveLength(0);
    },
  );

  it('uses the macOS keychain tool on darwin', async () => {
    expect(await firstCommandOf('darwin')).toBe('/usr/bin/security');
  });

  it('uses Secret Service on linux and on any other platform', async () => {
    expect(await firstCommandOf('linux')).toBe('secret-tool');
    expect(await firstCommandOf('freebsd')).toBe('secret-tool');
  });

  it('uses Windows PowerShell for DPAPI on win32, with the blob beside the vault', async () => {
    const folder = createScratchDir('wiring-');
    writeFileSync(path.join(folder, 'master-key.dpapi'), 'blob');
    const command = await firstCommandOf('win32', folder);
    expect(command).toMatch(/powershell\.exe$/u);
  });

  it('keeps the vault in a certificates folder under the app data root', () => {
    const wiring = createCertificateWiring({
      platform: 'linux',
      appDataRoot: '/data/browser-recorder',
      home: '/home/me',
      environment: {},
      keyStore: createMemoryKeyStore(),
    });
    expect(wiring.vaultFolder).toBe(
      path.join('/data/browser-recorder', 'certificates'),
    );
    expect(wiring.platform).toBe('linux');
  });

  it.each([
    ['1.1.1w', false],
    ['3.0.13', true],
  ])(
    'inspects with the legacy flag on OpenSSL %s: %s',
    async (openssl, hasFlag) => {
      const folder = createScratchDir('wiring-inspect-');
      const file = path.join(folder, 'client.p12');
      writeFileSync(file, 'not a certificate');
      const runner = createFakeCommandRunner([{ kind: 'missing' }]);
      const wiring = createCertificateWiring({
        platform: 'linux',
        appDataRoot: folder,
        home: folder,
        environment: {},
        keyStore: createMemoryKeyStore(),
        runner,
        openssl,
      });
      // A Windows host path is full of backslashes, which the typed-path rule
      // of a POSIX platform reads as shell escapes; quoted, as a terminal
      // quotes a dragged file, the path reaches the reader verbatim anywhere.
      await wiring.vault
        .prepareImport({ path: `"${file}"`, password: 'pw' })
        .catch(() => undefined);
      expect(runner.requests).toHaveLength(1);
      const args = runner.requests[0]?.args ?? [];
      expect(args.includes('--openssl-legacy-provider')).toBe(hasFlag);
    },
  );

  it('builds a working vault over the injected key store, never the real one', async () => {
    const keyStore: MasterKeyStore = createMemoryKeyStore();
    const wiring = createCertificateWiring({
      platform: 'darwin',
      appDataRoot: '/nonexistent/browser-recorder',
      home: '/home/me',
      environment: {},
      keyStore,
    });
    expect(await wiring.vault.list()).toEqual([]);
    expect(wiring.loadCheck.check('AAAA', 'x')).not.toBeNull();
  });
});
