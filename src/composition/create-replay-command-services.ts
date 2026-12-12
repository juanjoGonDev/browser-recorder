import { createInputFileReader } from '../cli/adapters/read-input-file.ts';
import type {
  InputFileContent,
  ReplayCommandServices,
  ReplayRun,
  RunView,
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
    pendingDialog:
      progress.pendingDialog === null
        ? null
        : {
            dialogType: progress.pendingDialog.dialogType,
            message: progress.pendingDialog.message,
            defaultValue: progress.pendingDialog.defaultValue,
          },
  };
}

function toReplayRun(launched: LaunchedReplay): ReplayRun {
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
    answerDialog: (answer) => {
      live.answerDialog(answer);
    },
    finished: live.finished.then((progress) =>
      toRunView(progress, launched.runDirectory),
    ),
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
    startReplay: async (slug, options) =>
      toReplayRun(
        await launchReplay(
          {
            library,
            planner,
            installation,
            replay,
            ...(certificates === undefined ? {} : { certificates }),
          },
          slug,
          options,
        ),
      ),
    now: deps.now,
    inputsOf: async (slug) => (await library.load(slug)).inputs ?? [],
    readInputFile: deps.readInputFile ?? createInputFileReader(process.stdin),
    today: () => replayDay(replay.parentEnv),
  };
}
