import type { VaultFailureDetail } from '../certificate-vault/domain/vault-errors.ts';
import {
  planLegacyProviderRelaunch,
  relaunchExitCode,
  shouldRelaunchForLegacyProvider,
  type RelaunchPlan,
} from './legacy-provider-relaunch.ts';

/** The use-time failure kind this notice explains. */
const LEGACY_PROVIDER_UNAVAILABLE: VaultFailureDetail['kind'] =
  'legacy-provider-unavailable';

const NOTICE_TEXT =
  'The TUI could not restart itself with the OpenSSL legacy provider, so old PKCS#12 files cannot be used. Start it from a Node.js build that includes the provider or re-export the certificate with AES-256.';

type SignalListener = () => void;

export interface RelaunchChild {
  on(event: 'spawn', listener: () => void): unknown;
  on(event: 'exit', listener: ExitListener): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  kill(signal: NodeJS.Signals): boolean;
}

type ExitListener = (
  code: number | null,
  signal: NodeJS.Signals | null,
) => void;

export interface RelaunchProcess {
  readonly execPath: string;
  readonly execArgv: readonly string[];
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform: NodeJS.Platform;
  readonly versions: { readonly openssl?: string };
  on(event: NodeJS.Signals, listener: SignalListener): unknown;
  off(event: NodeJS.Signals, listener: SignalListener): unknown;
}

export interface RelaunchDeps {
  readonly spawn: (
    command: string,
    args: readonly string[],
    options: { readonly stdio: 'inherit'; readonly env: RelaunchPlan['env'] },
  ) => RelaunchChild;
  readonly process: RelaunchProcess;
}

export type RelaunchOutcome =
  | { readonly kind: 'exited'; readonly exitCode: number }
  | { readonly kind: 'skipped' }
  | { readonly kind: 'spawn-failed' };

export interface RelaunchNotice {
  rememberSpawnFailure(): void;
  /** A one-line notice, only for `legacy-provider-unavailable` after a failed relaunch. */
  noticeFor(failureKind: string): string | null;
}

export function createRelaunchNotice(): RelaunchNotice {
  let hasSpawnFailed = false;
  return {
    rememberSpawnFailure: () => {
      hasSpawnFailed = true;
    },
    noticeFor: (failureKind) =>
      hasSpawnFailed && failureKind === LEGACY_PROVIDER_UNAVAILABLE
        ? NOTICE_TEXT
        : null,
  };
}

const NOOP: SignalListener = () => undefined;

/** Installs the parent's signal policy and returns the function that undoes it. */
function installSignalPolicy(
  process: RelaunchProcess,
  child: RelaunchChild,
): () => void {
  const ignored: NodeJS.Signals[] =
    process.platform === 'win32' ? ['SIGINT', 'SIGBREAK'] : ['SIGINT'];
  const forwarded = (['SIGTERM', 'SIGHUP'] as const).map((signal) => ({
    signal,
    listener: () => child.kill(signal),
  }));
  for (const signal of ignored) process.on(signal, NOOP);
  for (const { signal, listener } of forwarded) process.on(signal, listener);
  return () => {
    for (const signal of ignored) process.off(signal, NOOP);
    for (const { signal, listener } of forwarded) process.off(signal, listener);
  };
}

function waitForChild(
  deps: RelaunchDeps,
  child: RelaunchChild,
): Promise<RelaunchOutcome> {
  return new Promise((resolve) => {
    const removeSignalPolicy = installSignalPolicy(deps.process, child);
    // Once the child started, a later error must never start a second TUI here.
    let hasSpawned = false;
    child.on('spawn', () => {
      hasSpawned = true;
    });
    child.on('exit', (code, signal) => {
      removeSignalPolicy();
      const exitCode = relaunchExitCode(
        { code, signal },
        deps.process.platform,
      );
      resolve({ kind: 'exited', exitCode });
    });
    child.on('error', () => {
      if (hasSpawned) return;
      removeSignalPolicy();
      resolve({ kind: 'spawn-failed' });
    });
  });
}

/**
 * Restarts this process once with the legacy provider flag. A spawn failure is
 * reported as `spawn-failed` so the caller runs the TUI here and remembers why.
 */
export function relaunchTui(deps: RelaunchDeps): Promise<RelaunchOutcome> {
  const { process } = deps;
  if (!shouldRelaunchForLegacyProvider(process)) {
    return Promise.resolve({ kind: 'skipped' });
  }
  const plan = planLegacyProviderRelaunch(process);
  try {
    const child = deps.spawn(plan.command, plan.args, {
      stdio: 'inherit',
      env: plan.env,
    });
    return waitForChild(deps, child);
  } catch {
    return Promise.resolve({ kind: 'spawn-failed' });
  }
}
