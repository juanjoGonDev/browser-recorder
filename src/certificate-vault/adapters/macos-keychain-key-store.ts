import type { MasterKeyStore } from '../application/ports/master-key-store.ts';
import type { CommandOutcome, CommandRunner } from './command-runner.ts';
import {
  assertReadBack,
  decodeKey,
  encodeKey,
  keystoreFailure,
} from './key-codec.ts';
import {
  plainEnvironment,
  reasonFromOutcome,
  reasonFromText,
} from './keystore-outcome.ts';

export interface MacosKeychainDeps {
  readonly runner: CommandRunner;
  readonly environment: Readonly<Record<string, string | undefined>>;
  /** Only the opt-in real-keystore test changes it, to stay out of the way. */
  readonly account?: string;
}

// An absolute path: a PATH lookup could be hijacked to read the key.
const SECURITY_TOOL = '/usr/bin/security';
const DEFAULT_ACCOUNT = 'certificate-vault';
const SERVICE = 'browser-recorder';
const ITEM_NOT_FOUND_EXIT = 44;
const TOOL_TIMEOUT_MS = 20_000;

type Exited = Extract<CommandOutcome, { kind: 'exited' }>;

/**
 * `security -i` may exit 0 even when a command fails, so only a clear lock or
 * denial in stderr is trusted here; the read-back catches everything else.
 */
function assertAddWorked(outcome: Exited): void {
  const reason = reasonFromText(outcome.stderr);
  if (outcome.exitCode !== 0 || reason !== 'failed') {
    throw keystoreFailure(reason);
  }
}

export function createMacosKeychainKeyStore(
  deps: MacosKeychainDeps,
): MasterKeyStore {
  const env = plainEnvironment(deps.environment);
  const account = deps.account ?? DEFAULT_ACCOUNT;

  async function load(): Promise<Uint8Array | null> {
    const outcome = await deps.runner.run({
      command: SECURITY_TOOL,
      args: ['find-generic-password', '-a', account, '-s', SERVICE, '-w'],
      env,
      timeoutMs: TOOL_TIMEOUT_MS,
    });
    const reason = reasonFromOutcome(outcome);
    if (reason !== null) throw keystoreFailure(reason);
    if (outcome.kind !== 'exited') throw keystoreFailure('failed');
    if (outcome.exitCode === ITEM_NOT_FOUND_EXIT) return null;
    if (outcome.exitCode !== 0) {
      throw keystoreFailure(reasonFromText(outcome.stderr));
    }
    const key = decodeKey(outcome.stdout);
    if (key === null) throw keystoreFailure('failed');
    return key;
  }

  async function save(key: Uint8Array): Promise<void> {
    // The add command, key included, goes through stdin of `security -i`.
    const command = `add-generic-password -U -a ${account} -s ${SERVICE} -w ${encodeKey(key)}\n`;
    const outcome = await deps.runner.run({
      command: SECURITY_TOOL,
      args: ['-i'],
      env,
      stdin: command,
      timeoutMs: TOOL_TIMEOUT_MS,
    });
    const reason = reasonFromOutcome(outcome);
    if (reason !== null) throw keystoreFailure(reason);
    if (outcome.kind === 'exited') assertAddWorked(outcome);
    assertReadBack(await load(), key);
  }

  return { load, save };
}
