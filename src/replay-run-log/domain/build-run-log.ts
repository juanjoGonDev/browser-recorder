import { describeStep, pageTagOf } from '../../shared/domain/describe-step.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import {
  findInput,
  type InputValue,
} from '../../shared/domain/recording-inputs.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';
import { cleanLogText, cleanLogUrl } from './clean-log-text.ts';
import {
  collectTypedValues,
  createRedactor,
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
import { textWork, urlWork, variantWorkBound } from './redaction-work.ts';

const GENERIC_FAILURE = 'The replay failed.';

/** The step that was running when the replay ended did not finish. */
function stepStatus(
  status: StepProgressStatus,
  outcome: RunOutcome,
): RunStepStatus {
  if (status === 'done') return 'passed';
  if (status === 'skipped') return 'skipped';
  if (status === 'pending') return 'not-run';
  if (outcome === 'cancelled') return 'interrupted';
  return outcome === 'failed' ? 'failed' : 'passed';
}

type Clean = (text: string) => string;
/** A step's address after its page tag, read as one text. */
type CleanAddress = (tag: string, url: string) => string;

/** How each kind of free-text field is cleaned. */
interface Cleaners {
  /** Names, messages, warnings and output tails. */
  readonly text: Clean;
  /** A field that holds one URL as it came. */
  readonly url: Clean;
  /** What a step acts on. */
  readonly target: (event: RecordingEvent) => string;
}

/**
 * A step with an address (`goto`, `wait-for-url`, `page-opened`) gets it
 * cleaned as a URL field after its page tag, so a value across the two is
 * found; any other target, a URL template included, is free text.
 */
function cleanersOf(text: Clean, url: Clean, address: CleanAddress): Cleaners {
  return {
    text,
    url,
    target: (event) =>
      'url' in event && typeof event.url === 'string'
        ? address(pageTagOf(event), event.url)
        : text(describeStep(event, url).target),
  };
}

function redactingCleaners(redactor: ValueRedactor): Cleaners {
  return cleanersOf(
    (value) => cleanLogText(value, redactor),
    (value) => cleanLogUrl(value, redactor),
    (tag, value) => cleanLogUrl(value, redactor, tag),
  );
}

function buildSteps(input: RunLogInput, cleaners: Cleaners): RunStep[] {
  const events = flattenSteps(input.recording.events);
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
        ...(step.iteration == null ? {} : { iteration: step.iteration }),
        ...(step.pick == null ? {} : { pick: step.pick }),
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
const MASKED_INPUT = '•••';

// Only text is masked, and redacted: a number, a day or a flag is no secret,
// and text may be. Text with no declaration to tell is masked too.
function isMasked(input: RunLogInput, name: string, value: InputValue) {
  if (typeof value !== 'string') return false;
  return findInput(input.recording.inputs ?? [], name)?.type !== 'date';
}

function maskedInputs(input: RunLogInput): Pick<RunLogV1, 'inputs'> {
  const entries = Object.entries(input.inputs ?? {});
  if (entries.length === 0) return {};
  return {
    inputs: Object.fromEntries(
      entries.map(([name, value]) => [
        name,
        isMasked(input, name, value) ? MASKED_INPUT : value,
      ]),
    ),
  };
}

function suppliedValues(input: RunLogInput): readonly string[] {
  return Object.entries(input.inputs ?? {})
    .filter(([name, value]) => isMasked(input, name, value))
    .map(([, value]) => String(value));
}

function recordedValues(input: RunLogInput): readonly string[] {
  return collectTypedValues(flattenSteps(input.recording.events));
}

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
    ...maskedInputs(input),
    startedAt: input.startedAt.toISOString(),
    durationMs: input.durationMs,
    outcome: input.outcome,
    exitCode: input.exitCode,
    error: buildError(input, text),
    block: cleanBlock(input.block, url),
    ...(input.notFound == null ? {} : { notFound: input.notFound }),
    steps: buildSteps(input, cleaners),
    warnings: input.warnings.map(text),
    navigations: cleanUrls(input.navigations, url),
    requests: cleanUrls(input.requests, url),
    evidence: input.evidence,
    stderrTail: input.stderrTail.map(text),
  };
}

/**
 * The work of cleaning every free-text and URL field the log would hold. Past
 * `limit` a field counts its length alone, so the rest is not read.
 */
function freeTextWork(input: RunLogInput, limit: number): number {
  let work = 0;
  const count =
    (measure: (text: string) => number): Clean =>
    (text) => {
      work += work > limit ? text.length : measure(text);
      return text;
    };
  const address: CleanAddress = (tag, url) =>
    count(textWork)(tag) + count(urlWork)(url);
  assemble(input, cleanersOf(count(textWork), count(urlWork), address));
  return work;
}

/**
 * The structured fields and a placeholder for each free-text field: what a
 * run too large to redact in time is logged as. No text of the run is in it.
 */
function degrade(input: RunLogInput): RunLogV1 {
  const withheld: Clean = () => DEGRADED_TEXT;
  const log = assemble(
    input,
    cleanersOf(withheld, withheld, (tag) => sanitize(tag + DEGRADED_TEXT)),
  );
  return { ...log, warnings: [DEGRADED_WARNING, ...log.warnings] };
}

export interface BuildOptions {
  /** Characters of typed values plus free text that may be redacted. */
  readonly workBudget?: number;
}

/**
 * The work of redacting a run: its free text plus a bound of the variants of
 * its typed values, read without building them. Past `limit` it stops
 * reading and returns a number over it.
 */
export function redactionWork(
  input: RunLogInput,
  limit: number = Number.MAX_SAFE_INTEGER,
): number {
  const textLength = freeTextWork(input, limit);
  const typed = [...recordedValues(input), ...suppliedValues(input)];
  return textLength + variantWorkBound(typed, limit - textLength);
}

/** `null` when the work is over the budget: checked before any variant is built. */
function redactorWithin(
  input: RunLogInput,
  workBudget: number,
): ValueRedactor | null {
  if (redactionWork(input, workBudget) > workBudget) return null;
  return createRedactor(
    prepareValues(recordedValues(input), suppliedValues(input)),
  );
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
