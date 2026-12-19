import { flattenSteps } from '../shared/domain/recording-event.ts';
import type { BrowserInstallation } from '../environment-setup/application/ports/browser-installation.ts';
import { MANUAL_INSTALL_COMMAND } from '../environment-setup/application/ensure-browser.ts';
import type {
  ClientCertificateSource,
  PreparedCertificate,
} from '../replay/application/ports/client-certificate-source.ts';
import type { ProcessSpawner } from '../replay/application/ports/process-spawner.ts';
import { startReplay } from '../replay/application/replay-runner.ts';
import type { LiveReplay } from '../replay/application/replay-runner.ts';
import type {
  RunFolder,
  RunLogService,
} from '../replay-run-log/application/run-log-service.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import { runDay } from '../shared/domain/calendar-day.ts';
import type { Recording } from '../shared/domain/recording.ts';
import type { ResolvedInputs } from '../shared/domain/recording-inputs.ts';
import { resolveInputs } from '../shared/domain/resolve-inputs.ts';
import type { ReplayTiming } from '../shared/domain/replay-timing.ts';
import type { LaunchPlan, LaunchPlanner } from './browser-launch-plan.ts';
import { toReplayEnvironment } from './browser-launch-plan.ts';
import {
  missingFolderWarnings,
  reserveRunFolder,
  withRunLog,
} from './run-log-wiring.ts';

export interface ReplayDeps {
  readonly spawner: ProcessSpawner;
  readonly nodePath: string;
  readonly cancelGraceMs: number;
  /** The package root: the generated script resolves `patchright` from it. */
  readonly cwd: string;
  readonly scriptPathOf: (slug: string) => string;
  /** The parent environment; only the test seed is read from it. */
  readonly parentEnv?: Readonly<Record<string, string | undefined>>;
  /** Node options of a certificate replay; the legacy provider flag when absent. */
  readonly legacyProviderArgs?: readonly string[];
  /** Absent in tests that do not care: a replay then leaves no run folder. */
  readonly runLog?: RunLogService | undefined;
}

export interface ReplayLaunchDeps {
  readonly library: Pick<LibraryService, 'regenerateScript'>;
  readonly planner: Pick<LaunchPlanner, 'forReplay'>;
  readonly installation: Pick<BrowserInstallation, 'isInstalled'>;
  readonly replay: ReplayDeps;
  /** Absent until the certificate vault is wired: recordings then replay unassigned. */
  readonly certificates?: ClientCertificateSource;
}

export interface ReplayLaunchOptions {
  readonly timing: ReplayTiming;
  readonly isHeadless: boolean;
  /** Values resolved by the caller; the defaults alone when absent. */
  readonly inputs?: ResolvedInputs;
  readonly canAskDialogs?: boolean;
  /** Present only for an MCP replay session with explicit human handoff. */
  readonly managedRepeat?: {
    readonly maxRepeatBodies: number;
    readonly minimumRepeatIntervalMs: number;
  };
}

export interface LaunchedReplay {
  readonly recording: Recording;
  readonly live: LiveReplay;
  /** Cautions to show while the replay runs. */
  readonly warnings: readonly string[];
  /** Settles once the replay ended and its profile copy was deleted. */
  readonly released: Promise<void>;
  /** The folder of this run's log and evidence; `null` when it has none. */
  readonly runDirectory: string | null;
}

/** Releasing is cleanup: it must never turn a good run into a failure. */
function releaseQuietly(plan: LaunchPlan): Promise<void> {
  return plan.release().catch(() => undefined);
}

const BUNDLED_MISSING = 'Chromium (bundled) is not installed on this machine.';

function withInstallCommand(reason: string, cause?: unknown): Error {
  return new Error(`${reason}\nInstall it with: ${MANUAL_INSTALL_COMMAND}`, {
    cause,
  });
}

/**
 * A missing Chromium is reported with the manual command: replaying never
 * installs a browser by itself. The catalog always lists the bundled browser,
 * so the plan succeeds even when it is absent: the target is checked here.
 */
async function planReplay(
  deps: ReplayLaunchDeps,
  recording: Recording,
): Promise<LaunchPlan> {
  let plan: LaunchPlan;
  try {
    plan = await deps.planner.forReplay(recording.browser);
  } catch (error) {
    if (await deps.installation.isInstalled()) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw withInstallCommand(reason, error);
  }
  const isBundled = plan.target.executablePath === null;
  if (isBundled && !(await deps.installation.isInstalled())) {
    await releaseQuietly(plan);
    throw withInstallCommand(BUNDLED_MISSING);
  }
  return plan;
}

const TODAY_ENV = 'BROWSER_RECORDER_TODAY';

/** The day a replay reads relative dates on: pinned by the parent, or today. */
export function replayDay(parentEnv: ReplayDeps['parentEnv']): string {
  return runDay(parentEnv?.[TODAY_ENV], new Date());
}

/**
 * The run's inputs, or none for a recording without any. Nothing supplied
 * (the TUI, until it asks for values) runs on the defaults; a required input
 * then fails before a browser starts, naming the command that can pass it.
 */
function runInputs(
  recording: Recording,
  options: ReplayLaunchOptions,
  parentEnv: ReplayDeps['parentEnv'],
): ResolvedInputs | null {
  if (options.inputs !== undefined) return options.inputs;
  const declarations = recording.inputs ?? [];
  if (declarations.length === 0) return null;
  const today = replayDay(parentEnv);
  const resolution = resolveInputs(declarations, {}, today);
  if (resolution.kind === 'resolved') {
    return { values: resolution.values, today };
  }
  const problems = resolution.issues.map((issue) => issue.message).join(' ');
  throw new Error(
    `${problems} Run it with browser-recorder replay ${recording.slug} --input-file -.`,
  );
}

interface StartedRun {
  readonly started: LiveReplay;
  readonly folder: RunFolder | null;
  readonly recording: Recording;
  readonly options: ReplayLaunchOptions;
  readonly inputs: ResolvedInputs | null;
}

/**
 * A script that never started leaves no folder; one that did gets its log
 * written when it ends.
 */
async function logRun(
  run: StartedRun,
  runLog: RunLogService | undefined,
): Promise<{ live: LiveReplay; runDirectory: string | null }> {
  const { started, folder, recording, options, inputs } = run;
  if (runLog === undefined || folder === null) {
    return { live: started, runDirectory: null };
  }
  if (!started.isSpawned) {
    await runLog.discardRun(folder);
    return { live: started, runDirectory: null };
  }
  const context = {
    runLog,
    folder,
    recording,
    timing: options.timing,
    ...(inputs === null ? {} : { inputs: inputs.values }),
  };
  return { live: withRunLog(started, context), runDirectory: folder.path };
}

function spawnSettings(replay: ReplayDeps) {
  return {
    spawner: replay.spawner,
    nodePath: replay.nodePath,
    cancelGraceMs: replay.cancelGraceMs,
    ...(replay.parentEnv === undefined ? {} : { parentEnv: replay.parentEnv }),
    ...(replay.legacyProviderArgs === undefined
      ? {}
      : { legacyProviderArgs: replay.legacyProviderArgs }),
  };
}

function managedReplayEnvironment(
  options: ReplayLaunchOptions,
): Readonly<Record<string, string>> {
  if (options.managedRepeat === undefined) return {};
  return {
    BROWSER_RECORDER_MCP_MAX_REPEAT_BODIES: String(
      options.managedRepeat.maxRepeatBodies,
    ),
    BROWSER_RECORDER_MCP_MIN_REPEAT_INTERVAL_MS: String(
      options.managedRepeat.minimumRepeatIntervalMs,
    ),
    BROWSER_RECORDER_MCP_PAUSE_ON_MATCH: '1',
  };
}

function replayRequest(
  source: {
    readonly replay: ReplayDeps;
    readonly slug: string;
    readonly recording: Recording;
    readonly plan: LaunchPlan;
  },
  launch: {
    readonly options: ReplayLaunchOptions;
    readonly certificate: PreparedCertificate | null;
    readonly folder: RunFolder | null;
    readonly inputs: ResolvedInputs | null;
  },
) {
  const { replay, slug, recording, plan } = source;
  const { options, certificate, folder, inputs } = launch;
  return {
    scriptPath: replay.scriptPathOf(slug),
    cwd: replay.cwd,
    isHeadless: options.isHeadless,
    launchEnv: {
      ...toReplayEnvironment(plan.target),
      ...managedReplayEnvironment(options),
    },
    timing: options.timing,
    // The script numbers the steps of every branch in run order.
    stepOffsetsMs: flattenSteps(recording.events).map(
      (event) => event.offsetMs,
    ),
    ...(certificate === null ? {} : { certificate: certificate.handoff }),
    ...(folder === null ? {} : { runDirectory: folder.path }),
    ...(inputs === null ? {} : { inputs }),
    canAskDialogs: options.canAskDialogs === true,
  };
}

/**
 * Regenerates the script, plans the browser and starts the replay: the one
 * launch path the TUI and the command line share.
 */
export async function launchReplay(
  deps: ReplayLaunchDeps,
  slug: string,
  options: ReplayLaunchOptions,
): Promise<LaunchedReplay> {
  const { replay } = deps;
  // A script written before Patchright imports a package that is gone.
  const recording = await deps.library.regenerateScript(slug);
  const inputs = runInputs(recording, options, replay.parentEnv);
  // Unlock before planning: a refused certificate must not copy a profile.
  const certificate = (await deps.certificates?.handoffFor(recording)) ?? null;
  const plan = await planReplay(deps, recording);
  // Reserved as late as possible: any earlier failure leaves nothing behind.
  const folder = await reserveRunFolder(replay.runLog, slug);
  const started = startReplay(
    spawnSettings(replay),
    replayRequest(
      { replay, slug, recording, plan },
      { options, certificate, folder, inputs },
    ),
  );
  const { live, runDirectory } = await logRun(
    { started, folder, recording, options, inputs },
    replay.runLog,
  );
  const release = (): Promise<void> => releaseQuietly(plan);
  const released = live.finished.then(release, release);
  const warnings = [
    ...plan.warnings,
    ...(certificate?.warnings ?? []),
    ...missingFolderWarnings(replay.runLog, folder),
  ];
  return { recording, live, warnings, released, runDirectory };
}
