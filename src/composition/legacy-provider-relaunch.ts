import { constants } from 'node:os';

import { isEnvironmentNameIn } from '../shared/domain/environment-names.ts';
import { OPENSSL_LEGACY_PROVIDER_FLAG } from '../shared/domain/client-certificate.ts';
import { hasOpenSslProviders } from '../shared/domain/openssl-legacy-provider.ts';

/** Set in the child so a relaunched process never relaunches again. */
export const LEGACY_PROVIDER_GUARD = 'BROWSER_RECORDER_LEGACY_PROVIDER';

const GUARD_ON = '1';
const EXIT_FAILURE = 1;
const SIGNAL_EXIT_BASE = 128;
/** Debug logging prints launch options, so the child never inherits it. */
const DROPPED_ENV_KEYS: ReadonlySet<string> = new Set(['DEBUG', 'DEBUG_FILE']);

function isDroppedKey(name: string): boolean {
  return isEnvironmentNameIn(DROPPED_ENV_KEYS, name);
}

type Env = Readonly<Record<string, string | undefined>>;

export interface RelaunchContext {
  readonly execArgv: readonly string[];
  readonly env: Env;
  readonly versions: { readonly openssl?: string };
}

export interface RelaunchPlan {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

export interface ChildResult {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}

function hasFlagInNodeOptions(nodeOptions: string | undefined): boolean {
  return (nodeOptions ?? '')
    .split(/\s+/u)
    .includes(OPENSSL_LEGACY_PROVIDER_FLAG);
}

/** False when the flag is already active, unsupported, or we are the child. */
export function shouldRelaunchForLegacyProvider(
  context: RelaunchContext,
): boolean {
  if (context.env[LEGACY_PROVIDER_GUARD] === GUARD_ON) return false;
  if (!hasOpenSslProviders(context.versions.openssl)) return false;
  if (context.execArgv.includes(OPENSSL_LEGACY_PROVIDER_FLAG)) return false;
  return !hasFlagInNodeOptions(context.env['NODE_OPTIONS']);
}

function childEnv(env: Env): Readonly<Record<string, string>> {
  const kept = Object.entries(env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && !isDroppedKey(entry[0]),
  );
  return { ...Object.fromEntries(kept), [LEGACY_PROVIDER_GUARD]: GUARD_ON };
}

/** Same Node, same entry script and arguments, plus the legacy provider flag. */
export function planLegacyProviderRelaunch(input: {
  readonly execPath: string;
  readonly execArgv: readonly string[];
  readonly argv: readonly string[];
  readonly env: Env;
}): RelaunchPlan {
  return {
    command: input.execPath,
    args: [
      OPENSSL_LEGACY_PROVIDER_FLAG,
      ...input.execArgv,
      ...input.argv.slice(1),
    ],
    env: childEnv(input.env),
  };
}

/** The parent exits the way the child did; a signal death is 128+n on POSIX. */
export function relaunchExitCode(
  result: ChildResult,
  platform: NodeJS.Platform,
): number {
  if (result.code !== null) return result.code;
  if (result.signal === null || platform === 'win32') return EXIT_FAILURE;
  const signalNumber = constants.signals[result.signal] as number | undefined;
  return signalNumber === undefined
    ? EXIT_FAILURE
    : SIGNAL_EXIT_BASE + signalNumber;
}
