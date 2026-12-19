import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCommandRunner } from '../../../src/certificate-vault/adapters/command-runner.ts';
import { createLinuxSecretToolKeyStore } from '../../../src/certificate-vault/adapters/linux-secret-tool-key-store.ts';
import { createMacosKeychainKeyStore } from '../../../src/certificate-vault/adapters/macos-keychain-key-store.ts';
import { createNodeTextFile } from '../../../src/certificate-vault/adapters/node-vault-file.ts';
import { createWindowsDpapiKeyStore } from '../../../src/certificate-vault/adapters/windows-dpapi-key-store.ts';
import type { MasterKeyStore } from '../../../src/certificate-vault/application/ports/master-key-store.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { isRealKeystoreEnabled } from '../../support/real-keystore.ts';

const runner = createCommandRunner();
const environment = process.env;
const TOOL_TIMEOUT_MS = 20_000;

interface RealStore {
  readonly store: MasterKeyStore;
  readonly cleanup: () => Promise<void>;
}

// A unique account keeps the developer's real vault key untouched.
function realStore(account: string): RealStore {
  if (process.platform === 'darwin') {
    return {
      store: createMacosKeychainKeyStore({ runner, environment, account }),
      cleanup: async () => {
        await runner.run({
          command: '/usr/bin/security',
          args: [
            'delete-generic-password',
            '-a',
            account,
            '-s',
            'browser-recorder',
          ],
          env: {},
          timeoutMs: TOOL_TIMEOUT_MS,
        });
      },
    };
  }
  if (process.platform === 'win32') {
    const blob = createNodeTextFile(
      join(createScratchDir('dpapi-'), 'master-key.dpapi'),
    );
    return {
      store: createWindowsDpapiKeyStore({ runner, environment, blob }),
      cleanup: () => blob.remove(),
    };
  }
  return {
    store: createLinuxSecretToolKeyStore({ runner, environment, account }),
    cleanup: async () => {
      await runner.run({
        command: 'secret-tool',
        args: ['clear', 'service', 'browser-recorder', 'account', account],
        env: { ...environment } as Record<string, string>,
        timeoutMs: TOOL_TIMEOUT_MS,
      });
    },
  };
}

// Touches the developer's real OS keystore: skipped unless the developer opts in.
describe.skipIf(!isRealKeystoreEnabled(process.env))(
  'real OS keystore round trip (BROWSER_RECORDER_REAL_KEYSTORE_TESTS=1)',
  () => {
    it('stores, reads back and replaces a key under a unique account', async () => {
      const { store, cleanup } = realStore(
        `certificate-vault-test-${randomUUID()}`,
      );
      const first = new Uint8Array(32).fill(7);
      const second = new Uint8Array(32).fill(9);
      try {
        expect(await store.load()).toBeNull();
        await store.save(first);
        expect(await store.load()).toEqual(first);
        await store.save(second);
        expect(await store.load()).toEqual(second);
      } finally {
        await cleanup();
      }
    });
  },
);
