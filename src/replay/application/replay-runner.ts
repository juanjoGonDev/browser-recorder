import { serializeHandoffLine } from '../domain/certificate-handoff.ts';
import { parseProgressLine } from '../domain/parse-progress-line.ts';
import {
  applyExit,
  applyMessage,
  applyStderrLine,
  createReplayProgress,
  type ReplayProgress,
  type ReplayProgressOptions,
} from '../domain/replay-progress.ts';
import { inputEnvironment } from '../domain/input-environment.ts';
import { createLineSplitter } from '../domain/split-lines.ts';
import { timingEnvironment } from '../domain/timing-environment.ts';
import {
  RECORDED_TIMING,
  type ReplayTiming,
} from '../../shared/domain/replay-timing.ts';
import { OPENSSL_LEGACY_PROVIDER_FLAG } from '../../shared/domain/client-certificate.ts';
import { isEnvironmentNameIn } from '../../shared/domain/environment-names.ts';
import type { ClientCertificateHandoff } from '../../shared/domain/client-certificate.ts';
import type { DialogReply } from '../../shared/domain/recording-event.ts';
import type { ResolvedInputs } from '../../shared/domain/recording-inputs.ts';
import type {
  ProcessSpawner,
  SpawnedProcess,
} from './ports/process-spawner.ts';

export interface LiveReplay {
  /** `false` when the script never started: nothing ran, nothing to log. */
  readonly isSpawned: boolean;
  snapshot(): ReplayProgress;
  subscribe(listener: (progress: ReplayProgress) => void): () => void;
  cancel(): Promise<void>;
  /** Continues the repeat currently waiting for a human. */
  resume(): boolean;
  answerDialog(reply: DialogReply): void;
  readonly finished: Promise<ReplayProgress>;
}

export interface StartReplayDeps {
  readonly spawner: ProcessSpawner;
  readonly nodePath: string;
  readonly cancelGraceMs: number;
  /** After the first kill, how long before the child is killed for good. */
  readonly forceKillGraceMs?: number;
  /** The parent's environment; only the test seed is read from it. */
  readonly parentEnv?: Readonly<Record<string, string | undefined>>;
  /** Node options for a certificate replay; the legacy provider flag when absent. */
  readonly legacyProviderArgs?: readonly string[];
}

export interface StartReplayRequest {
  readonly scriptPath: string;
  readonly cwd: string;
  readonly isHeadless: boolean;
  /** Browser settings for the script, merged over the inherited environment. */
  readonly launchEnv: Readonly<Record<string, string>>;
  /** How the script paces its steps; recorded when absent. */
  readonly timing?: ReplayTiming;
  /** Recorded offset of every step, in order: drift is `elapsed - offset`. */
  readonly stepOffsetsMs: readonly number[];
  /** Decrypted certificate of an assigned recording; written to stdin only. */
  readonly certificate?: ClientCertificateHandoff;
  /** The folder this run owns for its evidence; absent when it has none. */
  readonly runDirectory?: string;
  /** The run's input values, already resolved; none when absent. */
  readonly inputs?: ResolvedInputs;
  readonly canAskDialogs?: boolean;
}

const ASK_DIALOGS_ENV = 'BROWSER_RECORDER_ASK_DIALOGS';
const HEADLESS_ENV = 'BROWSER_RECORDER_HEADLESS';
const RUN_DIR_ENV = 'BROWSER_RECORDER_RUN_DIR';
const ABORT_LINE = 'abort\n';
/** A script may absorb SIGTERM: quitting must still end in a bounded time. */
const DEFAULT_FORCE_KILL_GRACE_MS = 2000;
// Debug logging of the engine would print the certificate and its password, and
// every key a script types. It is blanked for every replay, in whatever letters
// the parent or the launch environment spells the name.
const DEBUG_NAMES: ReadonlySet<string> = new Set(['DEBUG', 'DEBUG_FILE']);

function debugOffEnvironment(
  ...sources: readonly Readonly<Record<string, string | undefined>>[]
): Record<string, string> {
  const spelled = sources
    .flatMap((source) => Object.keys(source))
    .filter((name) => isEnvironmentNameIn(DEBUG_NAMES, name));
  return Object.fromEntries(
    [...DEBUG_NAMES, ...spelled].map((name) => [name, '']),
  );
}

/**
 * The run folder, inputs, timing and the headless flag come after the launch
 * environment so it cannot undo them. The folder variable is always set, empty
 * without a folder, so a value in the user's shell never reaches the script.
 */
function spawnEnvironment(
  deps: StartReplayDeps,
  request: StartReplayRequest,
): Record<string, string> {
  return {
    ...request.launchEnv,
    [RUN_DIR_ENV]: request.runDirectory ?? '',
    [ASK_DIALOGS_ENV]: request.canAskDialogs === true ? '1' : '',
    ...inputEnvironment(request.inputs, deps.parentEnv ?? {}),
    ...timingEnvironment(
      request.timing ?? RECORDED_TIMING,
      deps.parentEnv ?? {},
    ),
    ...(request.isHeadless ? { [HEADLESS_ENV]: '1' } : {}),
    ...debugOffEnvironment(deps.parentEnv ?? {}, request.launchEnv),
  };
}

/** The flag is needed only for an assigned recording; others spawn as before. */
function spawnArguments(
  deps: StartReplayDeps,
  request: StartReplayRequest,
): string[] {
  if (request.certificate === undefined) return [request.scriptPath];
  const nodeArgs = deps.legacyProviderArgs ?? [OPENSSL_LEGACY_PROVIDER_FLAG];
  return [...nodeArgs, request.scriptPath];
}

function failedBeforeStart(
  request: StartReplayRequest,
  reason: unknown,
): LiveReplay {
  const message = reason instanceof Error ? reason.message : String(reason);
  const progress: ReplayProgress = {
    ...applyExit(
      createReplayProgress(request.stepOffsetsMs, progressOptions(request)),
      null,
      false,
    ),
    errorMessage: message,
  };
  return {
    isSpawned: false,
    snapshot: () => progress,
    subscribe: () => () => undefined,
    cancel: () => Promise.resolve(),
    resume: () => false,
    answerDialog: () => undefined,
    finished: Promise.resolve(progress),
  };
}

function progressOptions(request: StartReplayRequest): ReplayProgressOptions {
  return {
    isDriftTracked: (request.timing ?? RECORDED_TIMING).kind === 'recorded',
  };
}

/** Replays a script by spawning it and folding its output into progress. */
export function startReplay(
  deps: StartReplayDeps,
  request: StartReplayRequest,
): LiveReplay {
  let child: SpawnedProcess;
  try {
    child = deps.spawner.spawn({
      command: deps.nodePath,
      args: spawnArguments(deps, request),
      cwd: request.cwd,
      env: spawnEnvironment(deps, request),
    });
  } catch (error) {
    return failedBeforeStart(request, error);
  }
  // First write: the script reads the hand-off before it reads `abort`.
  if (request.certificate !== undefined) {
    child.writeStdin(serializeHandoffLine(request.certificate));
  }
  return new ReplayObserver(
    child,
    {
      termMs: deps.cancelGraceMs,
      forceMs: deps.forceKillGraceMs ?? DEFAULT_FORCE_KILL_GRACE_MS,
    },
    createReplayProgress(request.stepOffsetsMs, progressOptions(request)),
  );
}

interface CancelGrace {
  /** Wait for `abort` to work, then ask the child to stop. */
  readonly termMs: number;
  /** Wait for that request to work, then kill the child for good. */
  readonly forceMs: number;
}

/** Tracks one running child: progress snapshots, listeners and cancel. */
class ReplayObserver implements LiveReplay {
  readonly finished: Promise<ReplayProgress>;
  readonly isSpawned = true;
  private readonly child: SpawnedProcess;
  private readonly grace: CancelGrace;
  private progress: ReplayProgress;
  private isCancelRequested = false;
  private isExited = false;
  private readonly listeners = new Set<(progress: ReplayProgress) => void>();
  private readonly stdoutLines = createLineSplitter();
  private readonly stderrLines = createLineSplitter();

  constructor(
    child: SpawnedProcess,
    grace: CancelGrace,
    initialProgress: ReplayProgress,
  ) {
    this.child = child;
    this.grace = grace;
    this.progress = initialProgress;
    child.onStdout((chunk) => {
      this.stdoutLines.push(chunk).forEach(this.onStdoutLine);
    });
    child.onStderr((chunk) => {
      this.stderrLines.push(chunk).forEach(this.onStderrLine);
    });
    this.finished = new Promise((resolve) => {
      child.onExit((code) => {
        resolve(this.settle(code));
      });
    });
  }

  subscribe = (listener: (progress: ReplayProgress) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = (): ReplayProgress => this.progress;

  cancel = async (): Promise<void> => {
    if (this.isExited) return;
    this.isCancelRequested = true;
    this.child.writeStdin(ABORT_LINE);
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(() => {
        this.child.kill();
        timers.push(
          setTimeout(() => {
            this.child.kill(true);
          }, this.grace.forceMs),
        );
      }, this.grace.termMs),
    );
    await this.finished.finally(() => {
      timers.forEach(clearTimeout);
    });
  };

  resume = (): boolean => {
    const step = this.progress.pausedStep;
    if (step === null || step === undefined || this.isExited) return false;
    this.child.writeStdin(`continue ${String(step)}\n`);
    this.update({ ...this.progress, pausedStep: null });
    return true;
  };

  answerDialog = (reply: DialogReply): void => {
    const { pendingDialog } = this.progress;
    if (pendingDialog?.id !== reply.dialogId || this.isExited) return;
    const answer = { action: reply.action, promptText: reply.promptText };
    this.child.writeStdin(
      `dialog ${String(pendingDialog.id)} ${JSON.stringify(answer)}\n`,
    );
    this.update({ ...this.progress, pendingDialog: null });
  };

  private readonly onStdoutLine = (line: string): void => {
    this.update(applyMessage(this.progress, parseProgressLine(line)));
  };

  private readonly onStderrLine = (line: string): void => {
    this.update(applyStderrLine(this.progress, line));
  };

  private settle(code: number | null): ReplayProgress {
    this.isExited = true;
    this.stdoutLines.flush().forEach(this.onStdoutLine);
    this.stderrLines.flush().forEach(this.onStderrLine);
    this.update(applyExit(this.progress, code, this.isCancelRequested));
    return this.progress;
  }

  private update(next: ReplayProgress): void {
    this.progress = next;
    this.listeners.forEach((listener) => {
      listener(next);
    });
  }
}
