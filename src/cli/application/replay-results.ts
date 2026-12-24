import {
  buildResultEnvelope,
  type EnvelopeSource,
  type EnvelopeStatus,
} from '../../shared/domain/result-envelope.ts';
import { exitCodeFor } from '../domain/exit-code.ts';
import { formatResults } from '../domain/format-results.ts';
import type { CommandOutput } from './ports/command-output.ts';

const EXIT_SUCCESS = exitCodeFor({ kind: 'success' });
const EXIT_ASSERTION_FALSE = exitCodeFor({ kind: 'assertion-false' });
const CANCEL_EXIT_CODES: ReadonlySet<number> = new Set(
  (['SIGHUP', 'SIGINT', 'SIGTERM', 'SIGBREAK'] as const).map((signal) =>
    exitCodeFor({ kind: 'interrupted', signal }),
  ),
);

export function printResults(
  record: EnvelopeSource | undefined,
  output: CommandOutput,
): void {
  const lines = formatResults(record?.results ?? []);
  output.out(lines.map((line) => `${line}\n`).join(''));
}

export function successExitCode(record: EnvelopeSource | undefined): number {
  const isFalse = record?.results.some(
    (each) => each.kind === 'assert' && each.status === 'false',
  );
  return isFalse === true ? EXIT_ASSERTION_FALSE : EXIT_SUCCESS;
}

/** Everything a person reads moves to stderr; stdout is left for the envelope. */
export function toStderrOnly(output: CommandOutput): CommandOutput {
  return {
    out: (text) => {
      output.err(text);
    },
    err: (text) => {
      output.err(text);
    },
    flush: () => output.flush(),
    hasOutColor: output.hasErrColor,
    hasErrColor: output.hasErrColor,
  };
}

function statusOf(exitCode: number): EnvelopeStatus {
  if (exitCode === EXIT_SUCCESS || exitCode === EXIT_ASSERTION_FALSE) {
    return 'succeeded';
  }
  return CANCEL_EXIT_CODES.has(exitCode) ? 'cancelled' : 'failed';
}

/** One envelope for any outcome, with or without a run behind it. */
export function writeEnvelope(
  outcome: {
    readonly record: EnvelopeSource | undefined;
    readonly slug: string;
    readonly exitCode: number;
  },
  output: CommandOutput,
): void {
  const { record, slug, exitCode } = outcome;
  const source = record ?? {
    runId: '',
    slug,
    durationMs: 0,
    results: [],
    error: null,
  };
  const envelope = buildResultEnvelope({
    ...source,
    status: statusOf(exitCode),
  });
  output.out(`${JSON.stringify(envelope)}\n`);
}
