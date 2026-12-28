import { readResultRecord } from '../../shared/domain/read-result-record.ts';
import type { ResultRecord } from '../../shared/domain/result-record.ts';
import type { InputValues } from '../../shared/domain/recording-inputs.ts';
import {
  READABLE_RUN_LOG_VERSIONS,
  type RunNotFound,
  type RunOutcome,
  type RunStep,
} from './run-log.ts';

/** How the steps of a run ended; `notRun` is every step that did not finish. */
export interface StepCounts {
  readonly total: number;
  readonly done: number;
  readonly skipped: number;
  readonly notRun: number;
}

/** A summary lists the skipped steps up to here, and counts them all. */
export const MAX_LISTED_SKIPPED_STEPS = 500;

/** The part of a run log that says how a run ended, and nothing more. */
export interface RunLogSummary {
  readonly slug: string;
  readonly name: string;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly outcome: RunOutcome;
  readonly errorMessage: string | null;
  readonly failedStep: Pick<RunStep, 'index' | 'kind' | 'target'> | null;
  readonly isBlocked: boolean;
  readonly warnings: readonly string[];
  /** The log's inputs, text masked; `null` when the run had none. */
  readonly inputs: InputValues | null;
  readonly steps: StepCounts;
  readonly skippedSteps: readonly number[];
  readonly notFound: RunNotFound['reason'] | null;
  readonly results?: readonly ResultRecord[];
}

type Fields = Readonly<Record<string, unknown>>;

const OUTCOMES: readonly RunOutcome[] = ['succeeded', 'failed', 'cancelled'];

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readError(value: unknown): Fields | null | undefined {
  if (value === null) return null;
  if (!isFields(value) || typeof value['message'] !== 'string')
    return undefined;
  return value;
}

function failedStepOf(
  steps: unknown,
  error: Fields | null,
): RunLogSummary['failedStep'] {
  const index = error?.['step'];
  if (typeof index !== 'number' || !Array.isArray(steps)) return null;
  const step: unknown = steps.find(
    (candidate: unknown) => isFields(candidate) && candidate['index'] === index,
  );
  if (!isFields(step)) return null;
  const { kind, target } = step;
  return typeof kind === 'string' && typeof target === 'string'
    ? { index, kind, target }
    : null;
}

function textsOf(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

const NOT_FOUND_REASONS: readonly RunNotFound['reason'][] = [
  'none-found',
  'exhausted',
];

function readInputs(value: unknown): InputValues | null {
  if (!isFields(value)) return null;
  const entries = Object.entries(value).filter(([, input]) =>
    ['string', 'number', 'boolean'].includes(typeof input),
  );
  return Object.fromEntries(entries) as InputValues;
}

function readNotFound(value: unknown): RunNotFound['reason'] | null {
  const reason = isFields(value) ? value['reason'] : undefined;
  return NOT_FOUND_REASONS.find((known) => known === reason) ?? null;
}

function readResults(value: unknown): Pick<RunLogSummary, 'results'> {
  const list: readonly unknown[] = Array.isArray(value) ? value : [];
  const results = list.flatMap((item) => {
    const record = isFields(item) ? readResultRecord(item) : null;
    return record === null ? [] : [record];
  });
  return results.length === 0 ? {} : { results };
}

function statusOf(step: unknown): unknown {
  return isFields(step) ? step['status'] : undefined;
}

function countSteps(
  steps: unknown,
): Pick<RunLogSummary, 'steps' | 'skippedSteps'> {
  const list: readonly unknown[] = Array.isArray(steps) ? steps : [];
  const done = list.filter((step) => statusOf(step) === 'passed').length;
  const skipped = list.filter((step) => statusOf(step) === 'skipped');
  const numbers = skipped.flatMap((step) =>
    isFields(step) && typeof step['index'] === 'number' ? [step['index']] : [],
  );
  return {
    steps: {
      total: list.length,
      done,
      skipped: skipped.length,
      notRun: list.length - done - skipped.length,
    },
    skippedSteps: numbers.slice(0, MAX_LISTED_SKIPPED_STEPS),
  };
}

type Header = Pick<
  RunLogSummary,
  'slug' | 'name' | 'startedAt' | 'durationMs' | 'outcome'
>;

function readHeader(raw: Fields): Header | null {
  const { recording, startedAt, durationMs } = raw;
  const outcome = OUTCOMES.find((known) => known === raw['outcome']);
  if (!isFields(recording) || outcome === undefined) return null;
  const { slug, name } = recording;
  if (typeof slug !== 'string' || typeof name !== 'string') return null;
  if (typeof startedAt !== 'string' || typeof durationMs !== 'number') {
    return null;
  }
  return { slug, name, startedAt, durationMs, outcome };
}

/**
 * Reads a `run.json` that was parsed, or a log just built. Anything that is
 * not a version 1 or 2 log is `null`: the file is the user's and may be edited.
 */
export function summarizeRunLog(raw: unknown): RunLogSummary | null {
  if (
    !isFields(raw) ||
    !READABLE_RUN_LOG_VERSIONS.includes(raw['version'] as number)
  )
    return null;
  const header = readHeader(raw);
  const error = readError(raw['error']);
  if (header === null || error === undefined) return null;
  return {
    ...header,
    errorMessage: error === null ? null : String(error['message']),
    failedStep: failedStepOf(raw['steps'], error),
    isBlocked: isFields(raw['block']),
    warnings: textsOf(raw['warnings']),
    inputs: readInputs(raw['inputs']),
    ...countSteps(raw['steps']),
    notFound: readNotFound(raw['notFound']),
    ...readResults(raw['results']),
  };
}
