import type { MasterKeyStore } from '../application/ports/master-key-store.ts';
import type { CommandRunner } from './command-runner.ts';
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

export interface LinuxSecretToolDeps {
  readonly runner: CommandRunner;
  readonly environment: Readonly<Record<string, string | undefined>>;
  /** Only the opt-in real-keystore test changes it, to stay out of the way. */
  readonly account?: string;
}

// `secret-tool` comes from PATH: it is the documented libsecret-tools command.
const SECRET_TOOL = 'secret-tool';
const DEFAULT_ACCOUNT = 'certificate-vault';
const STORE_LABEL = '--label=browser-recorder certificate vault';
const TOOL_TIMEOUT_MS = 20_000;
const NOT_FOUND_EXIT = 1;

interface ToolContext {
  readonly runner: CommandRunner;
  readonly env: Record<string, string>;
  readonly attributes: readonly string[];
}

async function lookup(context: ToolContext): Promise<Uint8Array | null> {
  const outcome = await context.runner.run({
    command: SECRET_TOOL,
    args: ['lookup', ...context.attributes],
    env: context.env,
    timeoutMs: TOOL_TIMEOUT_MS,
  });
  const reason = reasonFromOutcome(outcome);
  if (reason !== null) throw keystoreFailure(reason);
  if (outcome.kind !== 'exited') throw keystoreFailure('failed');
  const isEmpty = outcome.stdout.trim() === '' && outcome.stderr.trim() === '';
  if (outcome.exitCode === NOT_FOUND_EXIT && isEmpty) return null;
  if (outcome.exitCode !== 0) {
    throw keystoreFailure(reasonFromText(outcome.stderr));
  }
  const key = decodeKey(outcome.stdout);
  if (key === null) throw keystoreFailure('failed');
  return key;
}

async function store(context: ToolContext, key: Uint8Array): Promise<void> {
  const outcome = await context.runner.run({
    command: SECRET_TOOL,
    args: ['store', STORE_LABEL, ...context.attributes],
    env: context.env,
    stdin: encodeKey(key),
    timeoutMs: TOOL_TIMEOUT_MS,
  });
  const reason = reasonFromOutcome(outcome);
  if (reason !== null) throw keystoreFailure(reason);
  if (outcome.kind === 'exited' && outcome.exitCode !== 0) {
    throw keystoreFailure(reasonFromText(outcome.stderr));
  }
  assertReadBack(await lookup(context), key);
}

export function createLinuxSecretToolKeyStore(
  deps: LinuxSecretToolDeps,
): MasterKeyStore {
  const context: ToolContext = {
    runner: deps.runner,
    env: plainEnvironment(deps.environment),
    attributes: [
      'service',
      'browser-recorder',
      'account',
      deps.account ?? DEFAULT_ACCOUNT,
    ],
  };
  return {
    load: () => lookup(context),
    save: (key) => store(context, key),
  };
}
