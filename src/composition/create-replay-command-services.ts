import path from 'node:path';

import { createInputFileReader } from '../cli/adapters/read-input-file.ts';
import type {
  InputFileContent,
  ReplayCommandServices,
  ReplayRun,
  RunView,
  StartOptions,
} from '../cli/application/ports/replay-command-services.ts';
import type { ClientCertificateSource } from '../replay/application/ports/client-certificate-source.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import type { BrowserInstallation } from '../environment-setup/application/ports/browser-installation.ts';
import type { LaunchPlanner } from './browser-launch-plan.ts';
import {
  launchReplay,
  replayDay,
  type LaunchedReplay,
  type ReplayDeps,
} from './launch-replay.ts';
import { toDialogView } from './replay-views.ts';
import { toFinishedRun } from './run-log-wiring.ts';
import { buildRunLog } from '../replay-run-log/domain/build-run-log.ts';
import type { RunLog } from '../replay-run-log/domain/run-log.ts';
import type { EnvelopeSource } from '../shared/domain/result-envelope.ts';

export interface ReplayCommandServicesDeps {
  readonly library: Pick<LibraryService, 'list' | 'load' | 'regenerateScript'>;
  readonly planner: Pick<LaunchPlanner, 'forReplay'>;
  readonly installation: Pick<BrowserInstallation, 'isInstalled'>;
  readonly replay: ReplayDeps;
  /** Absent until the certificate vault is wired. */
  readonly certificates?: ClientCertificateSource;
  /** A monotonic clock in milliseconds. */
  readonly now: () => number;
  /** Reads `--input-file`; the process's own standard input for `-` when absent. */
  readonly readInputFile?: (path: string) => Promise<InputFileContent>;
}

/** The slice of a replay snapshot the command line prints. */
function toRunView(
  progress: ReplayProgress,
  runDirectory: string | null,
): RunView {
  return {
    status: progress.status,
    steps: progress.steps.map(
      ({ index, status, elapsedMs, iteration, loopEnd, pick }) => ({
        index,
        status,
        elapsedMs,
        iteration,
        isLooping: loopEnd !== null,
        pick,
      }),
    ),
    lastStepIndex: progress.lastStepIndex,
    errorMessage: progress.errorMessage,
    notFound: progress.notFound,
    warnings: progress.warnings,
    stderrTail: progress.stderrTail,
    runDirectory,
    pendingDialog: toDialogView(progress.pendingDialog),
  };
}

interface RunContext {
  readonly options: StartOptions;
  readonly startedAt: Date;
  readonly elapsedMs: () => number;
}

function errorOf(log: RunLog): EnvelopeSource['error'] {
  if (log.error === null || log.outcome === 'cancelled') return log.error;
  const code = log.block === null ? log.notFound?.reason : 'blocked';
  return code === undefined ? log.error : { ...log.error, code };
}

function recordOf(
  launched: LaunchedReplay,
  progress: ReplayProgress,
  context: RunContext,
): EnvelopeSource {
  const { recording, runDirectory } = launched;
  const { options, startedAt } = context;
  const log = buildRunLog({
    ...toFinishedRun(progress, {
      recording,
      timing: options.timing,
      ...(options.inputs === undefined
        ? {}
        : { inputs: options.inputs.values }),
    }),
    startedAt,
    durationMs: context.elapsedMs(),
  });
  const stamp = startedAt.toISOString().replaceAll(/[:.]/gu, '-');
  return {
    runId:
      runDirectory === null
        ? `${stamp}-${recording.slug}`
        : path.basename(runDirectory),
    slug: recording.slug,
    status: log.outcome,
    durationMs: log.durationMs,
    results: log.results ?? [],
    error: errorOf(log),
  };
}

function toReplayRun(launched: LaunchedReplay, context: RunContext): ReplayRun {
  const { recording, live } = launched;
  return {
    name: recording.name,
    events: recording.events,
    warnings: launched.warnings,
    subscribe: (listener) =>
      live.subscribe((progress) => {
        listener(toRunView(progress, launched.runDirectory));
      }),
    cancel: () => live.cancel(),
    answerDialog: (reply) => {
      live.answerDialog(reply);
    },
    finished: live.finished.then((progress) => ({
      ...toRunView(progress, launched.runDirectory),
      record: recordOf(launched, progress, context),
    })),
    released: launched.released,
  };
}

/** The command line's view of the same launch path the TUI uses. */
export function createReplayCommandServices(
  deps: ReplayCommandServicesDeps,
): ReplayCommandServices {
  const { library, planner, installation, replay, certificates } = deps;
  return {
    listRecordings: async () =>
      (await library.list()).map((listing) =>
        listing.kind === 'valid'
          ? { slug: listing.summary.slug, name: listing.summary.name }
          : { slug: listing.slug, name: null },
      ),
    startReplay: async (slug, options) => {
      const startedAt = new Date();
      const startedAtMs = deps.now();
      const launched = await launchReplay(
        {
          library,
          planner,
          installation,
          replay,
          ...(certificates === undefined ? {} : { certificates }),
        },
        slug,
        options,
      );
      return toReplayRun(launched, {
        options,
        startedAt,
        elapsedMs: () => Math.round(deps.now() - startedAtMs),
      });
    },
    now: deps.now,
    inputsOf: async (slug) => (await library.load(slug)).inputs ?? [],
    readInputFile: deps.readInputFile ?? createInputFileReader(process.stdin),
    today: () => replayDay(replay.parentEnv),
  };
}
