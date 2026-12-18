import { describeStep } from '../../shared/domain/describe-step.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { exitCodeFor, type InterruptSignal } from '../domain/exit-code.ts';
import { findRecording } from '../domain/find-recording.ts';
import {
  createPainter,
  formatCancelled,
  formatFailure,
  formatRunLog,
  formatSuccess,
  formatWarning,
  type Painter,
} from '../domain/format-result.ts';
import { formatStepLine } from '../domain/format-step-line.ts';
import type { CliCommand } from '../domain/interpret-arguments.ts';
import type { CommandOutput } from './ports/command-output.ts';
import type { InterruptSignals } from './ports/interrupt-signals.ts';
import type {
  ReplayCommandServices,
  ReplayRun,
  RunView,
  StartOptions,
} from './ports/replay-command-services.ts';
import { prepareInputs } from './replay-inputs.ts';

export type ReplayCommand = Extract<CliCommand, { kind: 'replay' }>;

export interface ReplayCommandDeps {
  readonly services: ReplayCommandServices;
  readonly output: CommandOutput;
  readonly signals: InterruptSignals;
}

const EXIT_USAGE = exitCodeFor({ kind: 'usage' });
const EXIT_FAILURE = exitCodeFor({ kind: 'failure' });
const EXIT_SUCCESS = exitCodeFor({ kind: 'success' });
const FALLBACK_STEP_KIND = 'step';

/** The first Ctrl+C or SIGTERM cancels the run; later ones change nothing. */
interface InterruptWatch {
  received(): InterruptSignal | null;
  /** Settles with the first signal, so a pending read can be abandoned. */
  whenInterrupted(): Promise<InterruptSignal>;
  /** Cancels at once when a signal already arrived. */
  attach(run: ReplayRun): void;
  dispose(): void;
}

function cancelQuietly(run: ReplayRun): void {
  void run.cancel().catch(() => undefined);
}

function watchInterrupts(signals: InterruptSignals): InterruptWatch {
  let signal: InterruptSignal | null = null;
  let attached: ReplayRun | null = null;
  let notify: (received: InterruptSignal) => void = () => undefined;
  const interrupted = new Promise<InterruptSignal>((resolve) => {
    notify = resolve;
  });
  const stop = signals.listen((received) => {
    if (signal !== null) return;
    signal = received;
    notify(received);
    if (attached !== null) cancelQuietly(attached);
  });
  return {
    received: () => signal,
    whenInterrupted: () => interrupted,
    attach(run) {
      attached = run;
      if (signal !== null) cancelQuietly(run);
    },
    dispose: stop,
  };
}

function writeLines(write: (text: string) => void, lines: string[]): void {
  write(lines.map((line) => `${line}\n`).join(''));
}

type Resolution =
  | { readonly kind: 'slug'; readonly slug: string }
  | { readonly kind: 'exit'; readonly exitCode: number };

async function resolveRecording(
  query: string,
  deps: ReplayCommandDeps,
): Promise<Resolution> {
  const lookup = findRecording(await deps.services.listRecordings(), query);
  if (lookup.kind === 'found') return { kind: 'slug', slug: lookup.slug };
  const lines =
    lookup.kind === 'not-found'
      ? [`No recording matches "${query}". Open the library to see the names.`]
      : [
          `"${query}" matches more than one recording; use the slug of one:`,
          ...lookup.slugs.map((slug) => `  ${slug}`),
        ];
  writeLines((text) => {
    deps.output.err(text);
  }, lines);
  return { kind: 'exit', exitCode: EXIT_USAGE };
}

/** The last step the script reported or skipped: skipped steps get no marker. */
/**
 * A step prints once its marker is reached or it settles. Steps print in run
 * order, so a skipped branch after a taken one waits for the taken one.
 */
function isSettled(view: RunView, index: number): boolean {
  const status = view.steps[index]?.status ?? 'pending';
  return index <= (view.lastStepIndex ?? -1) || status !== 'pending';
}

function stepLine(
  steps: readonly RecordingEvent[],
  view: RunView,
  index: number,
): string | null {
  const event = steps[index];
  if (event === undefined) return null;
  const { kind, target } = describeStep(event);
  const step = view.steps[index];
  const isSkipped = step?.status === 'skipped';
  const line = formatStepLine({
    index,
    total: steps.length,
    kind,
    target,
    elapsedMs: isSkipped ? null : (step?.elapsedMs ?? null),
  });
  return isSkipped ? `${line} (skipped)` : line;
}

/** Prints each step once, the moment the script reports or skips it. */
function createStepPrinter(
  run: ReplayRun,
  output: CommandOutput,
): (view: RunView) => void {
  const steps = flattenSteps(run.events);
  let printed = -1;
  return (view) => {
    while (printed + 1 < steps.length && isSettled(view, printed + 1)) {
      printed += 1;
      const line = stepLine(steps, view, printed);
      if (line !== null) output.out(`${line}\n`);
    }
  };
}

const GENERIC_EXIT = /^The replay exited with code /u;
const ERROR_LINE = /error/iu;

/**
 * A script that dies before any step says why on stderr; the generic
 * "exited with code" summary hides that behind the tail.
 */
function explainEarlyExit(
  message: string,
  tail: readonly string[],
): { readonly message: string; readonly tail: readonly string[] } {
  const at = tail.findIndex((line) => ERROR_LINE.test(line));
  const found = tail[at];
  if (!GENERIC_EXIT.test(message) || found === undefined) {
    return { message, tail };
  }
  return { message: found.trim(), tail: tail.filter((_, i) => i !== at) };
}

function reportFailure(
  run: ReplayRun,
  view: RunView,
  painter: Painter,
): string[] {
  const index = view.lastStepIndex;
  const message = view.errorMessage ?? 'The replay failed.';
  const [first = message, ...moreMessage] = message.split('\n');
  const tail = [...moreMessage, ...view.stderrTail];
  if (index === null) {
    const early = explainEarlyExit(first, tail);
    return formatFailure(
      {
        name: run.name,
        step: null,
        message: early.message,
        stderrTail: early.tail,
      },
      painter,
    );
  }
  const kind = flattenSteps(run.events)[index]?.kind ?? FALLBACK_STEP_KIND;
  return formatFailure(
    {
      name: run.name,
      step: { index, kind },
      message: first,
      stderrTail: tail,
    },
    painter,
  );
}

function conclude(
  run: ReplayRun,
  view: RunView,
  context: { readonly deps: ReplayCommandDeps; readonly elapsedMs: number },
): number {
  const { output } = context.deps;
  const outPainter = createPainter(output.hasOutColor);
  const errPainter = createPainter(output.hasErrColor);
  view.warnings.forEach((warning) => {
    output.err(`${formatWarning(warning)}\n`);
  });
  if (view.status === 'succeeded') {
    output.out(`${formatSuccess(run.name, context.elapsedMs, outPainter)}\n`);
    return EXIT_SUCCESS;
  }
  if (view.status === 'cancelled') {
    output.err(`${formatCancelled(run.name, errPainter)}\n`);
    return exitCodeFor({ kind: 'interrupted', signal: 'SIGINT' });
  }
  writeLines(
    (text) => {
      output.err(text);
    },
    [
      ...reportFailure(run, view, errPainter),
      ...(view.runDirectory === null
        ? []
        : [formatRunLog(view.runDirectory, errPainter)]),
    ],
  );
  return EXIT_FAILURE;
}

async function startOrReport(
  slug: string,
  options: StartOptions,
  deps: ReplayCommandDeps,
): Promise<ReplayRun | null> {
  try {
    return await deps.services.startReplay(slug, options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const [, ...rest] = message.split('\n');
    writeLines(
      (text) => {
        deps.output.err(text);
      },
      formatFailure(
        { name: slug, step: null, message, stderrTail: rest },
        createPainter(deps.output.hasErrColor),
      ),
    );
    return null;
  }
}

async function runResolved(
  slug: string,
  options: StartOptions,
  context: {
    readonly deps: ReplayCommandDeps;
    readonly watch: InterruptWatch;
  },
): Promise<number> {
  const { deps, watch } = context;
  const startedAtMs = deps.services.now();
  const run = await startOrReport(slug, options, deps);
  if (run === null) return interruptedOr(watch, EXIT_FAILURE);
  watch.attach(run);
  run.warnings.forEach((warning) => {
    deps.output.err(`${formatWarning(warning)}\n`);
  });
  const print = createStepPrinter(run, deps.output);
  const unsubscribe = run.subscribe(print);
  const view = await run.finished;
  unsubscribe();
  print(view);
  await run.released;
  const signal = watch.received();
  if (signal !== null) {
    const painter = createPainter(deps.output.hasErrColor);
    deps.output.err(`${formatCancelled(run.name, painter)}\n`);
    return exitCodeFor({ kind: 'interrupted', signal });
  }
  const elapsedMs = deps.services.now() - startedAtMs;
  return conclude(run, view, { deps, elapsedMs });
}

/** An interrupt wins over whatever status the child ended with. */
function interruptedOr(watch: InterruptWatch, exitCode: number): number {
  const signal = watch.received();
  return signal === null
    ? exitCode
    : exitCodeFor({ kind: 'interrupted', signal });
}

/**
 * Replays one recording and returns the exit code. Output goes through the
 * port and the process ends only after the profile copy was deleted.
 */
export async function runReplayCommand(
  command: ReplayCommand,
  deps: ReplayCommandDeps,
): Promise<number> {
  const watch = watchInterrupts(deps.signals);
  try {
    const resolution = await resolveRecording(command.query, deps);
    if (resolution.kind === 'exit') return resolution.exitCode;
    // An open stdin pipe can hold the read forever: a signal abandons it, and
    // the process exit closes the stream.
    const prepared = await Promise.race([
      prepareInputs(command.inputs, resolution.slug, deps),
      watch.whenInterrupted(),
    ]);
    if (typeof prepared === 'string') return interruptedOr(watch, EXIT_FAILURE);
    if (prepared.kind === 'exit') {
      return interruptedOr(watch, prepared.exitCode);
    }
    if (watch.received() !== null) return interruptedOr(watch, EXIT_FAILURE);
    const { timing, isHeadless } = command;
    const { inputs } = prepared;
    const options = {
      timing,
      isHeadless,
      ...(inputs === null ? {} : { inputs }),
    };
    return await runResolved(resolution.slug, options, { deps, watch });
  } finally {
    watch.dispose();
  }
}
