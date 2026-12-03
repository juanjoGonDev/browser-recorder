import type { CertificateFileReader } from '../../src/certificate-vault/application/ports/certificate-file-reader.ts';
import type { CertificateInspector } from '../../src/certificate-vault/application/ports/certificate-inspector.ts';
import type { MasterKeyStore } from '../../src/certificate-vault/application/ports/master-key-store.ts';
import type { VaultFile } from '../../src/certificate-vault/application/ports/vault-file.ts';
import type { InspectionResult } from '../../src/certificate-vault/domain/inspection-result.ts';
import {
  VaultFailure,
  type VaultFailureDetail,
} from '../../src/certificate-vault/domain/vault-errors.ts';

export interface MemoryKeyStore extends MasterKeyStore {
  readonly loadCalls: () => number;
  readonly saveCalls: () => number;
  /** The key currently held, without counting as a call. */
  readonly held: () => Uint8Array | null;
  /** Makes every later call fail (or succeed again with `null`). */
  failWith(failure: VaultFailureDetail | null): void;
  /** Forgets the key, as if the user reset the keystore. */
  forget(): void;
}

export function createMemoryKeyStore(
  initialKey: Uint8Array | null = null,
): MemoryKeyStore {
  let key = initialKey;
  let failure: VaultFailureDetail | null = null;
  let loads = 0;
  let saves = 0;
  const rejection = (): Promise<never> | null =>
    failure === null ? null : Promise.reject(new VaultFailure(failure));
  return {
    load() {
      loads += 1;
      return (
        rejection() ??
        Promise.resolve(key === null ? null : new Uint8Array(key))
      );
    },
    save(next) {
      saves += 1;
      const broken = rejection();
      if (broken !== null) return broken;
      key = new Uint8Array(next);
      return Promise.resolve();
    },
    loadCalls: () => loads,
    saveCalls: () => saves,
    held: () => key,
    failWith(next) {
      failure = next;
    },
    forget() {
      key = null;
    },
  };
}

export interface MemoryVaultFile extends VaultFile {
  readonly text: () => string | null;
  readonly writeCalls: () => number;
  readonly removeCalls: () => number;
  readonly readCalls: () => number;
  /** Replaces the stored text directly, as an outside change or tampering. */
  overwrite(text: string | null): void;
}

export function createMemoryVaultFile(
  initial: string | null = null,
): MemoryVaultFile {
  let content = initial;
  let writes = 0;
  let removals = 0;
  let reads = 0;
  return {
    read() {
      reads += 1;
      return Promise.resolve(content);
    },
    write(text) {
      writes += 1;
      content = text;
      return Promise.resolve();
    },
    remove() {
      removals += 1;
      content = null;
      return Promise.resolve();
    },
    text: () => content,
    writeCalls: () => writes,
    removeCalls: () => removals,
    readCalls: () => reads,
    overwrite(text) {
      content = text;
    },
  };
}

export interface InspectorCall {
  readonly pfxBase64: string;
  readonly passphrase: string;
}

export interface FakeInspector extends CertificateInspector {
  readonly calls: readonly InspectorCall[];
}

/** Answers by pfx content; an unknown pfx is `not-a-certificate`. */
export function createFakeInspector(
  answers: Readonly<Record<string, InspectionResult>>,
): FakeInspector {
  const calls: InspectorCall[] = [];
  return {
    calls,
    inspect(pfxBase64, passphrase) {
      calls.push({ pfxBase64, passphrase });
      const answer = answers[pfxBase64] ?? { kind: 'not-a-certificate' };
      return Promise.resolve(answer);
    },
  };
}

/** Files by path: base64 text, or the failure reading it should throw. */
export function createFakeFileReader(
  files: Readonly<Record<string, string | VaultFailureDetail>>,
): CertificateFileReader & { readonly paths: readonly string[] } {
  const paths: string[] = [];
  return {
    paths,
    read(path) {
      paths.push(path);
      const file = files[path] as string | VaultFailureDetail | undefined;
      if (file === undefined) {
        return Promise.reject(new VaultFailure({ kind: 'file-missing' }));
      }
      if (typeof file !== 'string') {
        return Promise.reject(new VaultFailure(file));
      }
      return Promise.resolve(file);
    },
  };
}
