import { stepNote } from '../../shared/domain/describe-outcome.ts';
import { describeStep } from '../../shared/domain/describe-step.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { formatStepLine } from '../domain/format-step-line.ts';
import type { CommandOutput } from './ports/command-output.ts';
import type { ReplayRun, RunView } from './ports/replay-command-services.ts';

/** A loop or a pick shows what it did, so its line waits until it is over. */
function isOpen(
  view: RunView,
  index: number,
  event: RecordingEvent | undefined,
): boolean {
  if (view.status !== 'running') return false;
  const step = view.steps[index];
  if (event?.kind === 'repeat') return step?.isLooping === true;
  return (
    event?.kind === 'pick-first' &&
    step?.status === 'running' &&
    step.pick == null &&
    index === view.lastStepIndex
  );
}

/**
 * A step prints once its marker is reached or it settles. Steps print in run
 * order, so a skipped branch after a taken one waits for the taken one.
 */
function isSettled(
  view: RunView,
  index: number,
  event: RecordingEvent | undefined,
): boolean {
  if (isOpen(view, index, event)) return false;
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
    note: isSkipped || step === undefined ? '' : stepNote(event, step),
  });
  return isSkipped ? `${line} (skipped)` : line;
}

/** Prints each step once, the moment the script reports or skips it. */
export function createStepPrinter(
  run: ReplayRun,
  output: CommandOutput,
): (view: RunView) => void {
  const steps = flattenSteps(run.events);
  let printed = -1;
  return (view) => {
    while (
      printed + 1 < steps.length &&
      isSettled(view, printed + 1, steps[printed + 1])
    ) {
      printed += 1;
      const line = stepLine(steps, view, printed);
      if (line !== null) output.out(`${line}\n`);
    }
  };
}
