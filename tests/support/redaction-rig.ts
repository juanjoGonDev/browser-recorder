import { buildRunLog } from '../../src/replay-run-log/domain/build-run-log.ts';
import {
  collectTypedValues,
  createValueRedactor,
  type ValueRedactor,
} from '../../src/replay-run-log/domain/redact-values.ts';
import type {
  RunLogInput,
  RunLogV1,
} from '../../src/replay-run-log/domain/run-log.ts';
import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';

const TARGET = {
  locator: { kind: 'label', text: 'Field' },
  nth: null,
  framePath: [],
  description: 'Field',
} as const;

export function fillEvent(value: string): RecordingEvent {
  return {
    offsetMs: 0,
    pageId: 'page1',
    kind: 'fill',
    target: TARGET,
    value,
    isSensitive: false,
  };
}

export function clickEvent(): RecordingEvent {
  return {
    offsetMs: 0,
    pageId: 'page1',
    kind: 'click',
    target: TARGET,
    button: 'left',
    modifiers: [],
  };
}

/** The redactor a recording that typed these values gets. */
export function typed(...values: string[]): ValueRedactor {
  return createValueRedactor(collectTypedValues(values.map(fillEvent)));
}

/** A finished run over the events, with the free text a test wants to quote. */
export function runInput(
  events: readonly RecordingEvent[],
  overrides: Partial<RunLogInput> = {},
): RunLogInput {
  return {
    recording: {
      slug: 'demo',
      name: 'Demo',
      browser: {
        browserId: 'bundled',
        profileMode: 'ephemeral',
        sourceProfile: null,
      },
      events,
    },
    timing: 'recorded',
    startedAt: new Date('2026-03-05T14:07:09.123Z'),
    durationMs: 1500,
    outcome: 'failed',
    exitCode: 1,
    errorMessage: null,
    errorStepIndex: 0,
    steps: events.map((_, index) => ({
      index,
      status: 'done',
      elapsedMs: index,
      driftMs: 0,
    })),
    block: null,
    navigations: { entries: [], droppedCount: 0 },
    requests: { entries: [], droppedCount: 0 },
    evidence: [],
    warnings: [],
    stderrTail: [],
    ...overrides,
  };
}

export function logOf(
  events: readonly RecordingEvent[],
  overrides: Partial<RunLogInput> = {},
): RunLogV1 {
  return buildRunLog(runInput(events, overrides));
}
