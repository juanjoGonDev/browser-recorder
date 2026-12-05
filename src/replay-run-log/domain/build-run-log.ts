import { describeStep } from '../../shared/domain/describe-step.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { cleanLogText, cleanLogUrl } from './clean-log-text.ts';
import {
  collectTypedValues,
  createRedactor,
  distinctLength,
  prepareValues,
  type ValueRedactor,
} from './redact-values.ts';
import {
  DEGRADED_TEXT,
  DEGRADED_WARNING,
  REDACTION_WORK_BUDGET,
} from './redaction-budget.ts';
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

type Clean = (text: string) => string;

/** How each kind of free-text field is cleaned. */
interface Cleaners {
  /** Names, messages, warnings and output tails. */
  readonly text: Clean;
  /** A field that holds one URL as it came. */
  readonly url: Clean;
  /** What a step acts on. */
  readonly target: (event: RecordingEvent) => string;
}

/** Every field cleaned by `clean`, a step target from its original URL. */
function uniformCleaners(clean: Clean): Cleaners {
  return {
    text: clean,
    url: clean,
    target: (event) => clean(describeStep(event, (url) => url).target),
  };
}

/**
 * A step with an address (`goto`, `wait-for-url`, `page-opened`) gets it
 * cleaned as a URL field; any other target is free text.
 */
function redactingCleaners(redactor: ValueRedactor): Cleaners {
  const text: Clean = (value) => cleanLogText(value, redactor);
  const url: Clean = (value) => cleanLogUrl(value, redactor);
  return {
    text,
    url,
    target: (event) =>
      'url' in event
        ? describeStep(event, url).target
        : text(describeStep(event).target),
  };
}

function buildSteps(input: RunLogInput, cleaners: Cleaners): RunStep[] {
  const { events } = input.recording;
  return input.steps.flatMap((step) => {
    const event = events[step.index];
    if (event === undefined) return [];
    return [
      {
        index: step.index,
        kind: event.kind,
        target: cleaners.target(event),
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

function buildError(input: RunLogInput, clean: Clean): RunLogV1['error'] {
  if (input.errorMessage === null && input.outcome !== 'failed') return null;
  const message =
    input.errorMessage === null
      ? GENERIC_FAILURE
      : clean(firstLine(input.errorMessage));
  return { step: input.errorStepIndex, message };
}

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

/** The log with every free-text field passed through its cleaner. */
function assemble(input: RunLogInput, cleaners: Cleaners): RunLogV1 {
  const { text, url } = cleaners;
  return {
    version: RUN_LOG_VERSION,
    recording: {
      slug: input.recording.slug,
      name: text(input.recording.name),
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
    error: buildError(input, text),
    block: cleanBlock(input.block, url),
    steps: buildSteps(input, cleaners),
    warnings: input.warnings.map(text),
    navigations: cleanUrls(input.navigations, url),
    requests: cleanUrls(input.requests, url),
    evidence: input.evidence,
    stderrTail: input.stderrTail.map(text),
  };
}

/** The characters of free text the log would hold: the scanning work. */
function freeTextLength(input: RunLogInput): number {
  let length = 0;
  assemble(
    input,
    uniformCleaners((text) => {
      length += text.length;
      return text;
    }),
  );
  return length;
}

/**
 * The structured fields and a placeholder for each free-text field: what a
 * run too large to redact in time is logged as. No text of the run is in it.
 */
function degrade(input: RunLogInput): RunLogV1 {
  const log = assemble(
    input,
    uniformCleaners(() => DEGRADED_TEXT),
  );
  return { ...log, warnings: [DEGRADED_WARNING, ...log.warnings] };
}

export interface BuildOptions {
  /** Characters of typed values plus free text that may be redacted. */
  readonly workBudget?: number;
}

function redactorWithin(
  input: RunLogInput,
  workBudget: number,
): ValueRedactor | null {
  const typed = collectTypedValues(input.recording.events);
  const textLength = freeTextLength(input);
  if (distinctLength(typed) + textLength > workBudget) return null;
  const prepared = prepareValues(typed);
  if (prepared.length + textLength > workBudget) return null;
  return createRedactor(prepared);
}

/**
 * The run log of one finished replay. Pure: no clock and no IO. Redaction is
 * linear in the work it is given, and the work has a budget: over it, the
 * log keeps its structure and withholds its text, so a save never misses its
 * deadline and never writes text that was not redacted.
 */
export function buildRunLog(
  input: RunLogInput,
  options: BuildOptions = {},
): RunLogV1 {
  const redactor = redactorWithin(
    input,
    options.workBudget ?? REDACTION_WORK_BUDGET,
  );
  if (redactor === null) return degrade(input);
  return assemble(input, redactingCleaners(redactor));
}
