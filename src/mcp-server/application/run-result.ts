import { buildResultEnvelope } from '../../shared/domain/result-envelope.ts';
import type { RunSummary } from './ports/recorder-tools.ts';

type RunErrorCode =
  | 'step-failed'
  | 'blocked'
  | 'replay-failed'
  | 'cancelled'
  | 'none-found'
  | 'exhausted';

const RUN_RESULT_VERSION = 1;
const CANCELLED_MESSAGE = 'The replay was cancelled.';
const FAILED_MESSAGE = 'The replay failed.';

function errorCode(summary: RunSummary): RunErrorCode {
  if (summary.outcome === 'cancelled') return 'cancelled';
  if (summary.isBlocked) return 'blocked';
  if (summary.notFound !== null) return summary.notFound;
  return summary.failedStep === null ? 'replay-failed' : 'step-failed';
}

function runError(summary: RunSummary) {
  if (summary.outcome === 'succeeded') return null;
  const fallback =
    summary.outcome === 'cancelled' ? CANCELLED_MESSAGE : FAILED_MESSAGE;
  return {
    code: errorCode(summary),
    message: summary.errorMessage ?? fallback,
    step: summary.failedStep,
  };
}

export function runResult(
  summary: RunSummary,
): Readonly<Record<string, unknown>> {
  const isSuccess = summary.outcome === 'succeeded';
  const envelope = buildResultEnvelope({
    runId: summary.runId ?? '',
    slug: summary.slug,
    status: summary.outcome,
    durationMs: summary.durationMs,
    results: summary.results ?? [],
    error: null,
  });
  const emptyOutput = isSuccess ? {} : null;
  return {
    schemaVersion: RUN_RESULT_VERSION,
    runId: summary.runId,
    slug: summary.slug,
    name: summary.name,
    status: summary.outcome,
    startedAt: summary.startedAt,
    durationMs: summary.durationMs,
    output: envelope.results.length > 0 ? envelope.output : emptyOutput,
    resultsVersion: envelope.resultsVersion,
    results: envelope.results,
    warnings: summary.warnings,
    error: runError(summary),
    runFolder: summary.runFolder,
    inputs: summary.inputs,
    steps: summary.steps,
    skippedSteps: summary.skippedSteps,
  };
}
