import { win32 } from 'node:path';
import type { MasterKeyStore } from '../application/ports/master-key-store.ts';
import type { VaultFile } from '../application/ports/vault-file.ts';
import type { CommandRunner } from './command-runner.ts';
import {
  PROTECT_SCRIPT,
  UNPROTECT_SCRIPT,
  encodePowerShell,
} from './dpapi-scripts.ts';
import {
  assertReadBack,
  decodeKey,
  encodeKey,
  keystoreFailure,
} from './key-codec.ts';
import { plainEnvironment, reasonFromOutcome } from './keystore-outcome.ts';

export interface WindowsDpapiDeps {
  readonly runner: CommandRunner;
  readonly environment: Readonly<Record<string, string | undefined>>;
  /** Where `master-key.dpapi` lives, beside the vault file. */
  readonly blob: VaultFile;
}

const DEFAULT_SYSTEM_ROOT = 'C:\\Windows';
const TOOL_TIMEOUT_MS = 20_000;
const POWERSHELL_FLAGS = ['-NoLogo', '-NoProfile', '-NonInteractive'] as const;

type ScriptRunner = (script: string, stdin: string) => Promise<string>;

function createScriptRunner(deps: WindowsDpapiDeps): ScriptRunner {
  const env = plainEnvironment(deps.environment);
  // From SystemRoot, never from PATH: a hijacked PATH must not see the key.
  const powershell = win32.join(
    deps.environment['SystemRoot'] ?? DEFAULT_SYSTEM_ROOT,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  return async (script, stdin) => {
    const outcome = await deps.runner.run({
      command: powershell,
      args: [...POWERSHELL_FLAGS, '-EncodedCommand', encodePowerShell(script)],
      env,
      stdin,
      timeoutMs: TOOL_TIMEOUT_MS,
    });
    const reason = reasonFromOutcome(outcome);
    if (reason !== null) throw keystoreFailure(reason);
    if (outcome.kind !== 'exited' || outcome.exitCode !== 0) {
      throw keystoreFailure('failed');
    }
    return outcome.stdout.trim();
  };
}

export function createWindowsDpapiKeyStore(
  deps: WindowsDpapiDeps,
): MasterKeyStore {
  const runScript = createScriptRunner(deps);

  async function load(): Promise<Uint8Array | null> {
    const blob = await deps.blob.read();
    if (blob === null) return null;
    const key = decodeKey(await runScript(UNPROTECT_SCRIPT, blob));
    if (key === null) throw keystoreFailure('failed');
    return key;
  }

  async function save(key: Uint8Array): Promise<void> {
    const blob = await runScript(PROTECT_SCRIPT, encodeKey(key));
    if (blob === '') throw keystoreFailure('failed');
    await deps.blob.write(blob);
    assertReadBack(await load(), key);
  }

  return { load, save };
}
