import type {
  PublishedRuns,
  PublishedScript,
  RunReply,
} from '../automation-server/application/ports/published-runs.ts';
import type {
  RecorderTools,
  ReplayRequest,
  RunSummary,
} from '../mcp-server/application/ports/recorder-tools.ts';
import type { Recording } from '../shared/domain/recording.ts';
import {
  buildResultEnvelope,
  type EnvelopeSource,
  type ResultEnvelope,
} from '../shared/domain/result-envelope.ts';
import { resolveMcpReplayInputs } from './mcp-replay-inputs.ts';

export interface PublishedRunsDeps {
  readonly tools: Pick<RecorderTools, 'describeRecording' | 'replay'>;
  readonly load: (slug: string) => Promise<Recording>;
  readonly publish: readonly string[];
  readonly today: () => string;
}

/** A cause the results cannot show, reported with MCP's code for it. */
function runCause(summary: RunSummary): string | null {
  if (summary.outcome === 'cancelled') return null;
  return summary.isBlocked ? 'blocked' : summary.notFound;
}

function errorOf(summary: RunSummary): EnvelopeSource['error'] {
  const code = runCause(summary);
  if (code === null && summary.errorMessage === null) return null;
  return {
    ...(code === null ? {} : { code }),
    step: summary.failedStep?.index ?? null,
    message: summary.errorMessage ?? 'The replay did not finish.',
  };
}

function envelopeOf(summary: RunSummary): ResultEnvelope {
  return buildResultEnvelope({
    runId: summary.runId ?? '',
    slug: summary.slug,
    status: summary.outcome,
    durationMs: summary.durationMs,
    results: summary.results ?? [],
    error: errorOf(summary),
  });
}

/** A published recording that never copies a real profile, or `null`. */
async function served(
  deps: PublishedRunsDeps,
  slug: string,
): Promise<Recording | null> {
  if (!deps.publish.includes(slug)) return null;
  const recording = await deps.load(slug).catch(() => null);
  return recording?.browser.profileMode === 'copy-of-real' ? null : recording;
}

async function describe(
  deps: PublishedRunsDeps,
  slug: string,
): Promise<PublishedScript | null> {
  if ((await served(deps, slug)) === null) return null;
  const { name, inputs, results } = await deps.tools.describeRecording(slug);
  return { slug, name, inputs, results };
}

async function run(
  deps: PublishedRunsDeps,
  slug: string,
  request: Pick<ReplayRequest, 'inputs' | 'signal'>,
): Promise<RunReply> {
  const recording = await served(deps, slug);
  if (recording === null) return { kind: 'unknown' };
  try {
    resolveMcpReplayInputs(recording, request.inputs, deps.today());
  } catch (error) {
    return { kind: 'invalid', message: (error as Error).message };
  }
  try {
    const summary = await deps.tools.replay(slug, {
      ...request,
      isHeadless: true,
      timing: 'recorded',
    });
    return { kind: 'done', envelope: envelopeOf(summary) };
  } catch {
    return { kind: 'unavailable' };
  }
}

export function createPublishedRuns(deps: PublishedRunsDeps): PublishedRuns {
  return {
    async list() {
      const scripts = await Promise.all(
        deps.publish.map((slug) => describe(deps, slug)),
      );
      return scripts.filter((each) => each !== null);
    },
    describe: (slug) => describe(deps, slug),
    run: (slug, inputs, signal) => run(deps, slug, { inputs, signal }),
  };
}
