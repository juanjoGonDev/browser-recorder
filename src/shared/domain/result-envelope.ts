import type { ResultRecord, ResultValue } from './result-record.ts';

export const RESULTS_VERSION = 1;

export type EnvelopeStatus = 'succeeded' | 'failed' | 'cancelled';

export interface EnvelopeResult {
  readonly name: string;
  readonly kind: ResultRecord['kind'];
  readonly stepIndex: number;
  readonly status: ResultRecord['status'];
  readonly type?: ResultRecord['type'];
  readonly value: ResultValue;
  readonly code?: ResultRecord['code'];
}

export interface EnvelopeError {
  readonly code: string;
  readonly stepIndex: number | null;
  readonly message: string;
}

/** The one shape of a run's results, whoever asks for it. */
export interface ResultEnvelope {
  readonly resultsVersion: typeof RESULTS_VERSION;
  readonly runId: string;
  readonly slug: string;
  readonly status: EnvelopeStatus;
  readonly durationMs: number;
  readonly results: readonly EnvelopeResult[];
  readonly output: Readonly<Record<string, ResultValue>>;
  readonly error: EnvelopeError | null;
}

/** What a finished, already redacted run hands the builder. */
export interface EnvelopeSource {
  readonly runId: string;
  readonly slug: string;
  readonly status: EnvelopeStatus;
  readonly durationMs: number;
  readonly results: readonly ResultRecord[];
  readonly error: {
    readonly step: number | null;
    readonly message: string;
  } | null;
}

function envelopeResult(record: ResultRecord): EnvelopeResult {
  const { name, kind, step, status, type, value, code } = record;
  return {
    name,
    kind,
    stepIndex: step,
    status,
    ...(kind === 'assert' ? {} : { type }),
    value,
    ...(code === undefined ? {} : { code }),
  };
}

function failureCode(source: EnvelopeSource): string {
  const failed = source.results.find(
    (each) => each.status === 'error' || each.status === 'not-found',
  );
  if (failed !== undefined) return failed.code ?? failed.status;
  return source.status === 'cancelled' ? 'cancelled' : 'replay-failed';
}

function envelopeError(source: EnvelopeSource): EnvelopeError | null {
  if (source.status === 'succeeded') return null;
  return {
    code: failureCode(source),
    stepIndex: source.error?.step ?? null,
    message: source.error?.message ?? 'The replay did not finish.',
  };
}

export function buildResultEnvelope(source: EnvelopeSource): ResultEnvelope {
  return {
    resultsVersion: RESULTS_VERSION,
    runId: source.runId,
    slug: source.slug,
    status: source.status,
    durationMs: source.durationMs,
    results: source.results.map(envelopeResult),
    output: Object.fromEntries(
      source.results.map((each) => [each.name, each.value]),
    ),
    error: envelopeError(source),
  };
}
