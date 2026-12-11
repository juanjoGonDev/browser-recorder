import path from 'node:path';
import { createChildCertificateInspector } from '../certificate-vault/adapters/child-certificate-inspector.ts';
import {
  createCommandRunner,
  type CommandRunner,
} from '../certificate-vault/adapters/command-runner.ts';
import { createLinuxSecretToolKeyStore } from '../certificate-vault/adapters/linux-secret-tool-key-store.ts';
import { createMacosKeychainKeyStore } from '../certificate-vault/adapters/macos-keychain-key-store.ts';
import { createNodeCertificateFileReader } from '../certificate-vault/adapters/node-certificate-file-reader.ts';
import { createNodeTlsLoadCheck } from '../certificate-vault/adapters/node-tls-load-check.ts';
import { createNodeVaultCrypto } from '../certificate-vault/adapters/node-vault-crypto.ts';
import {
  createNodeTextFile,
  createNodeVaultFile,
} from '../certificate-vault/adapters/node-vault-file.ts';
import { createWindowsDpapiKeyStore } from '../certificate-vault/adapters/windows-dpapi-key-store.ts';
import {
  createCertificateVault,
  type CertificateVault,
} from '../certificate-vault/application/certificate-vault.ts';
import type { MasterKeyStore } from '../certificate-vault/application/ports/master-key-store.ts';
import type { TlsLoadCheck } from '../certificate-vault/application/ports/tls-load-check.ts';
import { legacyProviderArgs } from '../shared/domain/openssl-legacy-provider.ts';

type Environment = Readonly<Record<string, string | undefined>>;

const VAULT_FOLDER_NAME = 'certificates';
const WINDOWS_KEY_BLOB = 'master-key.dpapi';

export interface KeyStoreDeps {
  /** `process.platform`. */
  readonly platform: string;
  readonly runner: CommandRunner;
  readonly environment: Environment;
  readonly vaultFolder: string;
}

const FORBID_REAL_KEYSTORE = 'BROWSER_RECORDER_FORBID_REAL_KEYSTORE';
const ALLOW_REAL_KEYSTORE = 'BROWSER_RECORDER_REAL_KEYSTORE_TESTS';
const ENABLED = '1';

/**
 * A guard for test runs: the test configuration sets the first variable, so a
 * process a test spawns cannot reach the developer's keychain either, unless
 * the opt-in real keystore tests are enabled.
 */
function isRealKeystoreForbidden(environment: Environment): boolean {
  return (
    environment[FORBID_REAL_KEYSTORE] === ENABLED &&
    environment[ALLOW_REAL_KEYSTORE] !== ENABLED
  );
}

function createForbiddenKeyStore(): MasterKeyStore {
  const refuse = (): Promise<never> =>
    Promise.reject(
      new Error('A test tried to use the real keystore; inject a memory one.'),
    );
  return { load: refuse, save: refuse };
}

/** The OS keystore that guards the vault key on this platform. */
export function createKeyStoreFor(deps: KeyStoreDeps): MasterKeyStore {
  const { runner, environment } = deps;
  if (isRealKeystoreForbidden(environment)) return createForbiddenKeyStore();
  if (deps.platform === 'darwin') {
    return createMacosKeychainKeyStore({ runner, environment });
  }
  if (deps.platform === 'win32') {
    const blob = createNodeTextFile(
      path.join(deps.vaultFolder, WINDOWS_KEY_BLOB),
    );
    return createWindowsDpapiKeyStore({ runner, environment, blob });
  }
  return createLinuxSecretToolKeyStore({ runner, environment });
}

export interface CertificateWiringOptions {
  readonly platform: string;
  readonly appDataRoot: string;
  readonly home: string;
  readonly environment: Environment;
  /** Replaces the OS keystore, so tests never touch the real one. */
  readonly keyStore?: MasterKeyStore;
  /** Replaces the command runner, so tests spawn nothing. */
  readonly runner?: CommandRunner;
  /** `process.versions.openssl`: decides whether the inspector gets the flag. */
  readonly openssl?: string;
}

/** What the services need to use the vault; built once and shared. */
export interface CertificateWiring {
  readonly vault: CertificateVault;
  readonly loadCheck: TlsLoadCheck;
  readonly platform: string;
  readonly vaultFolder: string;
  /** The process environment, for the DEBUG guard. */
  readonly environment: Environment;
}

/** The real vault over Node and OS adapters: composition is the only place that joins them. */
export function createCertificateWiring(
  options: CertificateWiringOptions,
): CertificateWiring {
  const { platform, environment } = options;
  const vaultFolder = path.join(options.appDataRoot, VAULT_FOLDER_NAME);
  const runner = options.runner ?? createCommandRunner();
  const keys =
    options.keyStore ??
    createKeyStoreFor({ platform, runner, environment, vaultFolder });
  const vault = createCertificateVault({
    file: createNodeVaultFile(vaultFolder),
    keys,
    crypto: createNodeVaultCrypto(),
    inspector: createChildCertificateInspector({
      runner,
      execPath: process.execPath,
      environment,
      nodeArgs: legacyProviderArgs(options.openssl ?? process.versions.openssl),
    }),
    reader: createNodeCertificateFileReader(),
    now: () => new Date(),
    home: options.home,
    platform,
  });
  return {
    vault,
    loadCheck: createNodeTlsLoadCheck(),
    platform,
    vaultFolder,
    environment,
  };
}
