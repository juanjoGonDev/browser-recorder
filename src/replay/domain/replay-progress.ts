import type { NotFoundReason, ProgressMessage } from './parse-progress-line.ts';
import type { IdentifiedDialog } from '../../shared/domain/recording-event.ts';
import {
  createObservations,
  observe,
  type RunObservations,
} from './run-observations.ts';

/** A skipped step is in a branch a condition did not take; it never ran. */
export type StepStatus = 'pending' | 'running' | 'done' | 'skipped';
export type ReplayStatus = 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface StepProgress {
  readonly index: number;
  readonly status: StepStatus;
  /** The recorded offset the step should start at. */
  readonly offsetMs: number;
  /** Time from script start to the step marker, `null` until it ran. */
  readonly elapsedMs: number | null;
  /** `elapsedMs - offsetMs`, `null` until the step ran. */
  readonly driftMs: number | null;
  /** The iteration a repeat is in, `null` for any other step or before one. */
  readonly iteration: number | null;
  /** The last step of the body while a repeat runs; the repeat is not done before it. */
  readonly loopEnd: number | null;
  /** The candidate a pick-first chose, `null` until it chose one. */
  readonly pick: { readonly position: number; readonly scanned: number } | null;
}

/** A snapshot of a replay, rebuilt from the script's progress markers. */
export interface ReplayProgress extends RunObservations {
  readonly status: ReplayStatus;
  /** `false` in human timing, where offsets mean nothing and drift stays null. */
  readonly isDriftTracked: boolean;
  readonly steps: readonly StepProgress[];
  /** Highest `::step` index seen, `null` before the first marker. */
  readonly lastStepIndex: number | null;
  /** The repeat awaiting human review, absent before a handoff. */
  readonly pausedStep?: number | null;
  readonly exitCode: number | null;
  readonly errorMessage: string | null;
  /** The step the first script error names, `null` when it names none. */
  readonly errorStepIndex: number | null;
  /** The step that found nothing, `null` for every other ending. */
  readonly notFound: {
    readonly step: number;
    readonly reason: NotFoundReason;
  } | null;
  /** Non-fatal notes the script reported, such as a network settle cap. */
  readonly warnings: readonly string[];
  /** The JSON an inspection run printed, `null` for every other run. */
  readonly inspection: string | null;
  readonly stderrTail: readonly string[];
  readonly pendingDialog: IdentifiedDialog | null;
}

export const STDERR_TAIL_LINES = 10;
const EXIT_SUCCESS = 0;

export interface ReplayProgressOptions {
  readonly isDriftTracked: boolean;
}

export function createReplayProgress(
  stepOffsetsMs: readonly number[],
  options: ReplayProgressOptions = { isDriftTracked: true },
): ReplayProgress {
  return {
    status: 'running',
    isDriftTracked: options.isDriftTracked,
    steps: stepOffsetsMs.map((offsetMs, index) => ({
      index,
      status: 'pending',
      offsetMs,
      elapsedMs: null,
      driftMs: null,
      iteration: null,
      loopEnd: null,
      pick: null,
    })),
    lastStepIndex: null,
    exitCode: null,
    errorMessage: null,
    errorStepIndex: null,
    notFound: null,
    warnings: [],
    inspection: null,
    stderrTail: [],
    pendingDialog: null,
    ...createObservations(),
  };
}

type StepMessage = Extract<ProgressMessage, { kind: 'step' }>;
type SkipMessage = Extract<ProgressMessage, { kind: 'skip' }>;

/** Reaching a later step finishes the ones before it, but not a skipped one. */
function finish(step: StepProgress): StepProgress {
  return step.status === 'skipped'
    ? step
    : { ...step, status: 'done', loopEnd: null };
}

function skipStep(step: StepProgress, skip: SkipMessage): StepProgress {
  const isInRange = step.index >= skip.first && step.index <= skip.last;
  // A pick-first skip names only the step that is running.
  const isSkippable =
    step.status === 'pending' ||
    (step.status === 'running' && skip.first === skip.last);
  return isInRange && isSkippable ? { ...step, status: 'skipped' } : step;
}

function reachStep(
  step: StepProgress,
  reached: StepMessage,
  isDriftTracked: boolean,
): StepProgress {
  // A repeat runs until its body is over: its own steps do not finish it.
  const isLooping = step.loopEnd !== null && reached.index <= step.loopEnd;
  if (step.index < reached.index) return isLooping ? step : finish(step);
  if (step.index > reached.index) return step;
  const { elapsedMs } = reached;
  return {
    ...step,
    status: 'running',
    elapsedMs,
    driftMs:
      elapsedMs === null || !isDriftTracked ? null : elapsedMs - step.offsetMs,
  };
}

type IterationMessage = Extract<ProgressMessage, { kind: 'iteration' }>;
type PickMessage = Extract<ProgressMessage, { kind: 'pick' }>;

/** A new iteration: the repeat counts it and its body starts over. */
function startIteration(
  step: StepProgress,
  message: IterationMessage,
): StepProgress {
  if (step.index === message.step) {
    return { ...step, iteration: message.iteration, loopEnd: message.last };
  }
  const isBody = step.index >= message.first && step.index <= message.last;
  if (!isBody) return step;
  return {
    ...step,
    status: 'pending',
    elapsedMs: null,
    driftMs: null,
    iteration: null,
    loopEnd: null,
    pick: null,
  };
}

function keepPick(step: StepProgress, message: PickMessage): StepProgress {
  return step.index === message.step
    ? {
        ...step,
        pick: { position: message.position, scanned: message.scanned },
      }
    : step;
}

type ErrorMessage = Extract<ProgressMessage, { kind: 'error' }>;

/** The first error wins: later ones are consequences, such as a closed page. */
function foldError(
  progress: ReplayProgress,
  message: ErrorMessage,
): ReplayProgress {
  if (progress.errorMessage !== null) return progress;
  return {
    ...progress,
    errorMessage: message.message,
    errorStepIndex: message.index,
  };
}

type Folders = {
  readonly [K in ProgressMessage['kind']]: (
    progress: ReplayProgress,
    message: Extract<ProgressMessage, { kind: K }>,
  ) => ReplayProgress;
};

const FOLDERS: Folders = {
  step: (progress, message) => ({
    ...progress,
    lastStepIndex: message.index,
    steps: progress.steps.map((step) =>
      reachStep(step, message, progress.isDriftTracked),
    ),
  }),
  pause: (progress, message) => ({ ...progress, pausedStep: message.step }),
  resume: (progress) => ({ ...progress, pausedStep: null }),
  done: (progress) => ({ ...progress, steps: progress.steps.map(finish) }),
  skip: (progress, message) => ({
    ...progress,
    steps: progress.steps.map((step) => skipStep(step, message)),
  }),
  iteration: (progress, message) => ({
    ...progress,
    steps: progress.steps.map((step) => startIteration(step, message)),
  }),
  pick: (progress, message) => ({
    ...progress,
    steps: progress.steps.map((step) => keepPick(step, message)),
  }),
  none: (progress, message) => ({
    ...progress,
    notFound: { step: message.step, reason: message.reason },
  }),
  error: foldError,
  warning: (progress, message) => ({
    ...progress,
    warnings: [...progress.warnings, message.message],
  }),
  inspection: (progress, message) => ({
    ...progress,
    inspection: message.json,
  }),
  dialog: (progress, { id, dialogType, message, defaultValue }) => ({
    ...progress,
    pendingDialog: { id, dialogType, message, defaultValue },
  }),
  log: (progress) => progress,
  navigation: observe,
  request: observe,
  block: observe,
  evidence: observe,
  result: observe,
};

/** Folds one parsed stdout line into the snapshot. */
export function applyMessage(
  progress: ReplayProgress,
  message: ProgressMessage,
): ReplayProgress {
  const fold = FOLDERS[message.kind] as (
    progress: ReplayProgress,
    message: ProgressMessage,
  ) => ReplayProgress;
  return fold(progress, message);
}

export function applyStderrLine(
  progress: ReplayProgress,
  line: string,
): ReplayProgress {
  return {
    ...progress,
    stderrTail: [...progress.stderrTail, line].slice(-STDERR_TAIL_LINES),
  };
}

function exitStatus(
  exitCode: number | null,
  isCancelled: boolean,
): ReplayStatus {
  if (isCancelled) return 'cancelled';
  return exitCode === EXIT_SUCCESS ? 'succeeded' : 'failed';
}

function failureMessage(
  progress: ReplayProgress,
  status: ReplayStatus,
  exitCode: number | null,
): string | null {
  if (status !== 'failed') return progress.errorMessage;
  if (progress.errorMessage !== null) return progress.errorMessage;
  return exitCode === null
    ? 'The replay was terminated by a signal.'
    : `The replay exited with code ${String(exitCode)}.`;
}

/** Settles the snapshot once the child process has exited. */
export function applyExit(
  progress: ReplayProgress,
  exitCode: number | null,
  isCancelled: boolean,
): ReplayProgress {
  const status = exitStatus(exitCode, isCancelled);
  return {
    ...progress,
    ...(progress.pausedStep === undefined ? {} : { pausedStep: null }),
    status,
    exitCode,
    pendingDialog: null,
    errorMessage: failureMessage(progress, status, exitCode),
  };
}
