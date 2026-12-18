import { validateLabel } from '../domain/certificate-label.ts';
import {
  summarizeEntry,
  type CertificateSummary,
} from '../domain/certificate-summary.ts';
import type { VaultContents, VaultEntry } from '../domain/vault-contents.ts';
import { VaultFailure } from '../domain/vault-errors.ts';
import {
  commitImport,
  prepareImport,
  type ImportDeps,
  type ImportRequest,
  type PendingImport,
} from './import-certificate.ts';
import { createPendingImportSlot } from './pending-import.ts';
import type { CertificateFileReader } from './ports/certificate-file-reader.ts';
import type { CertificateInspector } from './ports/certificate-inspector.ts';
import type { MasterKeyStore } from './ports/master-key-store.ts';
import type { VaultCrypto } from './ports/vault-crypto.ts';
import type { VaultFile } from './ports/vault-file.ts';
import { createVaultStore, type Mutation } from './vault-store.ts';

export interface CertificateVault {
  /** With no vault file this is `[]` and the keystore is never asked. */
  list(): Promise<readonly CertificateSummary[]>;
  prepareImport(request: ImportRequest): Promise<PendingImport>;
  commitImport(token: string, label: string): Promise<CertificateSummary>;
  discardImport(token: string): void;
  rename(id: string, label: string): Promise<CertificateSummary>;
  remove(id: string): Promise<void>;
  /** The only call that returns secrets; expiry is judged by the caller. */
  unlockForUse(id: string): Promise<UnlockedCertificate>;
}

export interface UnlockedCertificate {
  readonly summary: CertificateSummary;
  readonly pfxBase64: string;
  readonly passphrase: string;
}

export interface CertificateVaultDeps {
  readonly file: VaultFile;
  readonly keys: MasterKeyStore;
  readonly crypto: VaultCrypto;
  readonly inspector: CertificateInspector;
  readonly reader: CertificateFileReader;
  readonly now: () => Date;
  readonly home: string;
  readonly platform: string;
}

const missing = (): VaultFailure =>
  new VaultFailure({ kind: 'certificate-missing' });

function findEntry(entries: readonly VaultEntry[], id: string): VaultEntry {
  const entry = entries.find((candidate) => candidate.id === id);
  if (entry === undefined) throw missing();
  return entry;
}

function renameMutation(
  id: string,
  label: string,
): (contents: VaultContents) => Mutation<VaultEntry> {
  return (contents) => {
    const target = findEntry(contents.entries, id);
    const others = contents.entries.filter((entry) => entry.id !== id);
    const check = validateLabel(
      label,
      others.map((entry) => entry.label),
    );
    if (!check.isValid) {
      throw new VaultFailure({
        kind: 'invalid-label',
        problem: check.problem,
        label,
      });
    }
    const renamed = { ...target, label: check.label };
    const entries = contents.entries.map((entry) =>
      entry.id === id ? renamed : entry,
    );
    return { next: { entries }, result: renamed };
  };
}

function removeMutation(
  id: string,
): (contents: VaultContents) => Mutation<undefined> {
  return (contents) => {
    findEntry(contents.entries, id);
    const entries = contents.entries.filter((entry) => entry.id !== id);
    return { next: { entries }, result: undefined };
  };
}

export function createCertificateVault(
  deps: CertificateVaultDeps,
): CertificateVault {
  const store = createVaultStore(deps);
  const slot = createPendingImportSlot(() => deps.crypto.newId());
  const importDeps: ImportDeps = { ...deps, store, slot };
  return {
    async list() {
      const { entries } = await store.load();
      return entries.map((entry) => summarizeEntry(entry, deps.now()));
    },
    prepareImport: (request) => prepareImport(importDeps, request),
    commitImport: (token, label) => commitImport(importDeps, token, label),
    discardImport: (token) => {
      slot.discard(token);
    },
    async rename(id, label) {
      const renamed = await store.update(renameMutation(id, label));
      return summarizeEntry(renamed, deps.now());
    },
    async remove(id) {
      await store.update(removeMutation(id));
    },
    async unlockForUse(id) {
      const { entries } = await store.load();
      const entry = findEntry(entries, id);
      return {
        summary: summarizeEntry(entry, deps.now()),
        pfxBase64: entry.pfx,
        passphrase: entry.passphrase,
      };
    },
  };
}
