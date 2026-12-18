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

export function gotoEvent(
  url: string,
  pageId: RecordingEvent['pageId'] = 'page1',
): RecordingEvent {
  return { offsetMs: 0, pageId, kind: 'goto', url };
}

/** The run's URL fields (navigation, request and block) all at `url`. */
export function urlFields(url: string): Partial<RunLogInput> {
  return {
    navigations: {
      entries: [{ step: 0, tab: 1, status: 200, method: 'GET', url, atMs: 1 }],
      droppedCount: 0,
    },
    requests: {
      entries: [
        {
          step: 0,
          tab: 1,
          status: 500,
          failure: null,
          resourceType: 'document',
          method: 'GET',
          url,
          atMs: 2,
        },
      ],
      droppedCount: 0,
    },
    block: {
      step: 0,
      tab: 1,
      reason: 'status',
      status: 403,
      vendor: null,
      supportId: null,
      url,
    },
  };
}

/** What a log keeps of the URL fields: the target of step 1, then navigation, request and block. */
export function urlFieldsOf(log: RunLogV1): readonly string[] {
  return [
    log.steps[1]?.target ?? '',
    log.navigations.entries[0]?.url ?? '',
    log.requests.entries[0]?.url ?? '',
    log.block?.url ?? '',
  ];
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
