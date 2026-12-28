import type {
  DescribedStep,
  RecordingDescription,
  DescribedResult,
} from '../mcp-server/application/ports/recorder-tools.ts';
import {
  inputSchemaOf,
  inputViewsOf,
} from '../mcp-server/domain/input-schema.ts';
import { outlineSteps } from '../mcp-server/domain/step-outline.ts';
import { buildRunLog } from '../replay-run-log/domain/build-run-log.ts';
import type { RunLogInput } from '../replay-run-log/domain/run-log.ts';
import type { Recording } from '../shared/domain/recording.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../shared/domain/recording-event.ts';
import { reduceUrl } from '../shared/domain/reduce-url.ts';

/** A model reads the description: past this it is noise, not context. */
const MAX_DESCRIBED_STEPS = 500;
const EPOCH = new Date(0);
const NO_ENTRIES = { entries: [], droppedCount: 0 } as const;
const DETAILED_KINDS: ReadonlySet<string> = new Set([
  'if',
  'repeat',
  'pick-first',
]);

/** A condition, a loop, a check or a value bound to an input or a template. */
function hasDetail(event: RecordingEvent): boolean {
  if (event.kind === 'fill') return typeof event.value !== 'string';
  return DETAILED_KINDS.has(event.kind);
}

export function logInput(
  recording: Recording,
  run: Partial<RunLogInput>,
): RunLogInput {
  return {
    recording,
    timing: 'recorded',
    startedAt: EPOCH,
    durationMs: 0,
    outcome: 'succeeded',
    exitCode: 0,
    errorMessage: null,
    errorStepIndex: null,
    steps: [],
    block: null,
    navigations: NO_ENTRIES,
    requests: NO_ENTRIES,
    evidence: [],
    warnings: [],
    stderrTail: [],
    ...run,
  };
}

/** The shown steps as a run log would show them, so they are redacted alike. */
function describedSteps(
  recording: Recording,
  shown: readonly RecordingEvent[],
): readonly DescribedStep[] {
  const outline = outlineSteps(recording.events);
  const log = buildRunLog(
    logInput(recording, {
      steps: shown.map((_, index) => ({
        index,
        status: 'pending',
        elapsedMs: null,
        driftMs: null,
      })),
    }),
  );
  return log.steps.map((step): DescribedStep => {
    const event = shown[step.index];
    const { index, kind, target } = step;
    const place = outline[index] ?? {
      index,
      depth: 0,
      parent: null,
      branch: null,
    };
    return {
      ...place,
      kind,
      target,
      detail: event !== undefined && hasDetail(event) ? target : null,
    };
  });
}

function describedResults(
  events: readonly RecordingEvent[],
): RecordingDescription['results'] {
  return events.flatMap<DescribedResult>((event, step) => {
    if (event.kind === 'assert') {
      return [{ name: event.name, kind: event.kind, type: 'boolean', step }];
    }
    return event.kind === 'extract'
      ? [{ name: event.name, kind: event.kind, type: event.type, step }]
      : [];
  });
}

export function describeRecording(recording: Recording): RecordingDescription {
  const steps = flattenSteps(recording.events);
  const shown = steps.slice(0, MAX_DESCRIBED_STEPS);
  const { slug, name, startUrl } = recording;
  const declarations = recording.inputs ?? [];
  return {
    slug,
    name,
    schemaVersion: recording.schemaVersion,
    // Origin and path only: the query of the first page may carry a token.
    startUrl: startUrl === null ? null : reduceUrl(startUrl),
    inputs: inputViewsOf(declarations),
    inputSchema: inputSchemaOf(declarations),
    stepCount: steps.length,
    steps: describedSteps(recording, shown),
    isTruncated: steps.length > shown.length,
    results: describedResults(steps),
  };
}
