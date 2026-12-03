import type { InspectionResult } from '../../src/certificate-vault/domain/inspection-result.ts';
import type { VaultFailureDetail } from '../../src/certificate-vault/domain/vault-errors.ts';
import { RIG_NOW } from './certificate-vault-builders.ts';
import { createNodeVaultCrypto } from '../../src/certificate-vault/adapters/node-vault-crypto.ts';
import type { VaultCrypto } from '../../src/certificate-vault/application/ports/vault-crypto.ts';
import {
  createCertificateVault,
  type CertificateVault,
} from '../../src/certificate-vault/application/certificate-vault.ts';
import {
  type FakeInspector,
  type MemoryKeyStore,
  type MemoryVaultFile,
  createFakeFileReader,
  createFakeInspector,
  createMemoryKeyStore,
  createMemoryVaultFile,
} from './memory-certificate-vault.ts';

export interface VaultRigOptions {
  readonly files?: Readonly<Record<string, string | VaultFailureDetail>>;
  readonly inspections?: Readonly<Record<string, InspectionResult>>;
}

export interface VaultRig {
  readonly vault: CertificateVault;
  /** Another vault instance over the same file and keystore (another process). */
  readonly build: () => CertificateVault;
  readonly keyStore: MemoryKeyStore;
  readonly file: MemoryVaultFile;
  readonly inspector: FakeInspector;
  readonly reader: ReturnType<typeof createFakeFileReader>;
  readonly crypto: VaultCrypto;
}

/** The real vault over memory fakes and the real crypto. */
export function createVaultRig(options: VaultRigOptions = {}): VaultRig {
  const keyStore = createMemoryKeyStore();
  const file = createMemoryVaultFile();
  const inspector = createFakeInspector(options.inspections ?? {});
  const reader = createFakeFileReader(options.files ?? {});
  const crypto = createNodeVaultCrypto();
  const build = (): CertificateVault =>
    createCertificateVault({
      file,
      keys: keyStore,
      crypto,
      inspector,
      reader,
      now: () => RIG_NOW,
      home: '/home/me',
      platform: 'linux',
    });
  return { vault: build(), build, keyStore, file, inspector, reader, crypto };
}
