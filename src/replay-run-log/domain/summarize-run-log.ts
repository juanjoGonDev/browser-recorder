import { RUN_LOG_VERSION, type RunOutcome, type RunStep } from './run-log.ts';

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
 * not a version 1 log is `null`: the file is the user's and may be edited.
 */
export function summarizeRunLog(raw: unknown): RunLogSummary | null {
  if (!isFields(raw) || raw['version'] !== RUN_LOG_VERSION) return null;
  const header = readHeader(raw);
  const error = readError(raw['error']);
  if (header === null || error === undefined) return null;
  return {
    ...header,
    errorMessage: error === null ? null : String(error['message']),
    failedStep: failedStepOf(raw['steps'], error),
    isBlocked: isFields(raw['block']),
    warnings: textsOf(raw['warnings']),
  };
}
