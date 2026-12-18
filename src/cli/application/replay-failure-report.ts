import { notFoundMessage } from '../../shared/domain/describe-outcome.ts';
import { flattenSteps } from '../../shared/domain/recording-event.ts';
import { formatFailure, type Painter } from '../domain/format-result.ts';
import type { ReplayRun, RunView } from './ports/replay-command-services.ts';

const FALLBACK_STEP_KIND = 'step';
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

/** The step a failure is told at, and what it says about it. */
function failureOf(
  run: ReplayRun,
  view: RunView,
): { readonly index: number | null; readonly message: string } {
  const { notFound } = view;
  if (notFound == null) {
    return {
      index: view.lastStepIndex,
      message: view.errorMessage ?? 'The replay failed.',
    };
  }
  const event = flattenSteps(run.events)[notFound.step];
  return {
    index: notFound.step,
    message: notFoundMessage(notFound.reason, event),
  };
}

export function reportFailure(
  run: ReplayRun,
  view: RunView,
  painter: Painter,
): string[] {
  const { index, message } = failureOf(run, view);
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
    { name: run.name, step: { index, kind }, message: first, stderrTail: tail },
    painter,
  );
}
