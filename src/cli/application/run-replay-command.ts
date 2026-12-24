import { exitCodeFor, type InterruptSignal } from '../domain/exit-code.ts';
import { findRecording } from '../domain/find-recording.ts';
import {
  createPainter,
  formatCancelled,
  formatFailure,
  formatRunLog,
  formatSuccess,
  formatWarning,
} from '../domain/format-result.ts';

import type { CliCommand } from '../domain/interpret-arguments.ts';
import type { CommandOutput } from './ports/command-output.ts';
import type { DialogAsker } from './ports/dialog-asker.ts';
import type { InterruptSignals } from './ports/interrupt-signals.ts';
import type {
  ReplayCommandServices,
  ReplayRun,
  RunView,
  StartOptions,
} from './ports/replay-command-services.ts';
import { createDialogResponder } from './replay-dialog-answers.ts';
import { reportFailure } from './replay-failure-report.ts';
import {
  printResults,
  successExitCode,
  toStderrOnly,
  writeEnvelope,
} from './replay-results.ts';
import { prepareInputs } from './replay-inputs.ts';
import { createStepPrinter } from './replay-step-printer.ts';

export type ReplayCommand = Extract<CliCommand, { kind: 'replay' }>;

export interface ReplayCommandDeps {
  readonly services: ReplayCommandServices;
  readonly output: CommandOutput;
  readonly signals: InterruptSignals;
  readonly dialogAsker?: DialogAsker;
}

const EXIT_USAGE = exitCodeFor({ kind: 'usage' });
const EXIT_FAILURE = exitCodeFor({ kind: 'failure' });
const EXIT_NOT_FOUND = exitCodeFor({ kind: 'not-found' });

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
    printResults(view.record, output);
    return successExitCode(view.record);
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
  printResults(view.record, output);
  return view.notFound == null ? EXIT_FAILURE : EXIT_NOT_FOUND;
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

interface RunDialogs {
  readonly onView: (view: RunView) => void;
  readonly stop: () => void;
  readonly failure: () => string | null;
}

function createRunDialogs(
  print: (view: RunView) => void,
  run: ReplayRun,
  asker: DialogAsker | undefined,
): RunDialogs {
  let failure: string | null = null;
  if (asker === undefined) {
    return { onView: print, stop: () => undefined, failure: () => null };
  }
  const responder = createDialogResponder(asker, {
    send: (reply) => {
      run.answerDialog(reply);
    },
    fail: (message) => {
      failure = message;
      cancelQuietly(run);
    },
  });
  return {
    onView: (view) => {
      print(view);
      responder.respond(view);
    },
    stop: () => {
      responder.stop();
    },
    failure: () => failure,
  };
}

function reportDialogFailure(
  run: ReplayRun,
  message: string,
  deps: ReplayCommandDeps,
): number {
  writeLines(
    (text) => {
      deps.output.err(text);
    },
    formatFailure(
      { name: run.name, step: null, message, stderrTail: [] },
      createPainter(deps.output.hasErrColor),
    ),
  );
  return EXIT_FAILURE;
}

async function runResolved(
  slug: string,
  options: StartOptions,
  context: {
    readonly deps: ReplayCommandDeps;
    readonly watch: InterruptWatch;
    readonly finished: (view: RunView) => void;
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
  const dialogs = createRunDialogs(print, run, deps.dialogAsker);
  const unsubscribe = run.subscribe(dialogs.onView);
  const view = await run.finished;
  context.finished(view);
  unsubscribe();
  dialogs.stop();
  deps.dialogAsker?.close();
  print(view);
  await run.released;
  const signal = watch.received();
  if (signal !== null) {
    const painter = createPainter(deps.output.hasErrColor);
    deps.output.err(`${formatCancelled(run.name, painter)}\n`);
    return exitCodeFor({ kind: 'interrupted', signal });
  }
  const failure = dialogs.failure();
  if (failure !== null) return reportDialogFailure(run, failure, deps);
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

/** What a command learned on its way, for the envelope. */
interface Trace {
  slug: string;
  record: RunView['record'];
}

async function execute(
  command: ReplayCommand,
  deps: ReplayCommandDeps,
  trace: Trace,
): Promise<number> {
  const watch = watchInterrupts(deps.signals);
  try {
    const resolution = await resolveRecording(command.query, deps);
    if (resolution.kind === 'exit') return resolution.exitCode;
    trace.slug = resolution.slug;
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
      canAskDialogs: deps.dialogAsker !== undefined,
      ...(inputs === null ? {} : { inputs }),
    };
    const finished = (view: RunView): void => {
      trace.record = view.record;
    };
    const context = { deps, watch, finished };
    return await runResolved(resolution.slug, options, context);
  } finally {
    watch.dispose();
  }
}

/**
 * Replays one recording and returns the exit code. Output goes through the
 * port and the process ends only after the profile copy was deleted. With
 * `--json`, stdout holds the envelope alone.
 */
export async function runReplayCommand(
  command: ReplayCommand,
  deps: ReplayCommandDeps,
): Promise<number> {
  const trace: Trace = { slug: command.query, record: undefined };
  const human = command.isJson ? toStderrOnly(deps.output) : deps.output;
  const exitCode = await execute(command, { ...deps, output: human }, trace);
  if (command.isJson) {
    writeEnvelope({ ...trace, exitCode }, deps.output);
  }
  return exitCode;
}
