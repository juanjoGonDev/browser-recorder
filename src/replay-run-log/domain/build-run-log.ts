import { describeStep } from '../../shared/domain/describe-step.ts';
import { cleanLogText } from './clean-log-text.ts';
import {
  collectTypedValues,
  createValueRedactor,
  type ValueRedactor,
} from './redact-values.ts';
import {
  RUN_LOG_VERSION,
  type CappedEntries,
  type RunBlock,
  type RunLogInput,
  type RunLogV1,
  type RunOutcome,
  type RunStep,
  type RunStepStatus,
  type StepProgressStatus,
} from './run-log.ts';

const GENERIC_FAILURE = 'The replay failed.';

/** The step that was running when the replay ended did not finish. */
function stepStatus(
  status: StepProgressStatus,
  outcome: RunOutcome,
): RunStepStatus {
  if (status === 'done') return 'passed';
  if (status === 'pending') return 'not-run';
  if (outcome === 'cancelled') return 'interrupted';
  return outcome === 'failed' ? 'failed' : 'passed';
}

function buildSteps(input: RunLogInput, redact: ValueRedactor): RunStep[] {
  const { events } = input.recording;
  return input.steps.flatMap((step) => {
    const event = events[step.index];
    if (event === undefined) return [];
    const description = describeStep(event);
    return [
      {
        index: step.index,
        kind: description.kind,
        target: cleanLogText(description.target, redact),
        status: stepStatus(step.status, input.outcome),
        startedAtMs: step.elapsedMs,
        driftMs: step.driftMs,
      },
    ];
  });
}

/** One line is enough: the rest of an engine error is a call log. */
function firstLine(text: string): string {
  return text.split('\n')[0] ?? '';
}

function buildError(
  input: RunLogInput,
  redact: ValueRedactor,
): RunLogV1['error'] {
  if (input.errorMessage === null && input.outcome !== 'failed') return null;
  const message =
    input.errorMessage === null
      ? GENERIC_FAILURE
      : cleanLogText(firstLine(input.errorMessage), redact);
  return { step: input.errorStepIndex, message };
}

type Clean = (text: string) => string;

function cleanBlock(block: RunBlock | null, clean: Clean): RunBlock | null {
  return block === null ? null : { ...block, url: clean(block.url) };
}

function cleanUrls<T extends { readonly url: string }>(
  capped: CappedEntries<T>,
  clean: Clean,
): CappedEntries<T> {
  return {
    ...capped,
    entries: capped.entries.map((entry) => ({
      ...entry,
      url: clean(entry.url),
    })),
  };
}

/** The run log of one finished replay. Pure: no clock and no IO. */
export function buildRunLog(input: RunLogInput): RunLogV1 {
  const redact = createValueRedactor(
    collectTypedValues(input.recording.events),
  );
  const clean = (text: string): string => cleanLogText(text, redact);
  return {
    version: RUN_LOG_VERSION,
    recording: {
      slug: input.recording.slug,
      name: clean(input.recording.name),
    },
    browser: {
      id: input.recording.browser.browserId,
      profileMode: input.recording.browser.profileMode,
    },
    timing: input.timing,
    startedAt: input.startedAt.toISOString(),
    durationMs: input.durationMs,
    outcome: input.outcome,
    exitCode: input.exitCode,
    error: buildError(input, redact),
    block: cleanBlock(input.block, clean),
    steps: buildSteps(input, redact),
    warnings: input.warnings.map(clean),
    navigations: cleanUrls(input.navigations, clean),
    requests: cleanUrls(input.requests, clean),
    evidence: input.evidence,
    stderrTail: input.stderrTail.map(clean),
  };
}
