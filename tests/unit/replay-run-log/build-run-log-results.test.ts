import { describe, expect, it } from 'vitest';

import { buildRunLog } from '../../../src/replay-run-log/domain/build-run-log.ts';
import type { RunLogInput } from '../../../src/replay-run-log/domain/run-log.ts';
import { summarizeRunLog } from '../../../src/replay-run-log/domain/summarize-run-log.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { resultRecord } from '../../support/result-records.ts';
import { extractStep } from '../../support/result-steps.ts';
import { cssTarget } from '../../support/workflow-steps.ts';

const PIN = '4821';
const FILL: RecordingEvent = {
  kind: 'fill',
  offsetMs: 0,
  pageId: 'page1',
  target: cssTarget('#pin'),
  value: PIN,
  isSensitive: true,
};
const EVENTS: RecordingEvent[] = [
  FILL,
  extractStep(1, { name: 'echo' }),
  extractStep(2, {
    name: 'total',
    type: 'number',
    transforms: [{ kind: 'number', decimal: '.', group: '' }],
  }),
  extractStep(3, { name: 'link' }),
];

function input(overrides: Partial<RunLogInput> = {}): RunLogInput {
  return {
    recording: {
      slug: 'shop',
      name: 'Shop',
      browser: {
        browserId: 'bundled',
        profileMode: 'ephemeral',
        sourceProfile: null,
      },
      events: EVENTS,
    },
    timing: 'recorded',
    startedAt: new Date('2026-03-05T14:07:09.123Z'),
    durationMs: 900,
    outcome: 'succeeded',
    exitCode: 0,
    errorMessage: null,
    errorStepIndex: null,
    steps: [],
    block: null,
    navigations: { entries: [], droppedCount: 0 },
    requests: { entries: [], droppedCount: 0 },
    evidence: [],
    warnings: [],
    stderrTail: [],
    ...overrides,
  };
}

const echo = resultRecord({ name: 'echo', step: 1, value: `pin ${PIN}` });
const total = resultRecord({
  name: 'total',
  step: 2,
  type: 'number',
  value: Number(PIN),
});
const link = resultRecord({
  name: 'link',
  step: 3,
  value: 'https://shop.test/p?token=abc#x',
});

describe('src/replay-run-log/domain/build-results.ts', () => {
  it('masks a secret in text, keeps a number and strips a URL query', () => {
    const log = buildRunLog(input({ results: [echo, total, link] }));
    expect(log.results?.map((each) => each.value)).toEqual([
      'pin [redacted]',
      Number(PIN),
      'https://shop.test/p',
    ]);
    expect(log.version).toBe(2);
    expect(log.isPartial).toBeUndefined();
  });

  it('strips the query of a relative address and of list items', () => {
    const log = buildRunLog(
      input({
        results: [{ ...link, value: '/p?token=abc' }],
      }),
    );
    expect(log.results?.[0]?.value).toBe('/p');
  });

  it.each(['product.php?token=abc', '?token=abc', 'a/b#token=abc'])(
    'strips the query of the URL attribute %s',
    (value) => {
      const href = extractStep(1, {
        name: 'echo',
        source: { kind: 'attribute', name: 'href' },
      });
      const log = buildRunLog({
        ...input({ results: [{ ...echo, value }] }),
        recording: { ...input().recording, events: [FILL, href] },
      });
      expect(log.results?.[0]?.value).not.toContain('token');
    },
  );

  it.each([
    ['a bound input', { value: { kind: 'input', name: 'code' } }],
    ['a template', { value: { kind: 'template', text: 'u-{code}' } }],
  ])('masks the value of %s filled into a sensitive field', (_title, bound) => {
    const fill = { ...FILL, ...bound } as RecordingEvent;
    const log = buildRunLog({
      ...input({
        results: [{ ...echo, value: 'saw zebra-77' }],
        inputs: { code: 'zebra-77' },
      }),
      recording: {
        ...input().recording,
        inputs: [{ name: 'code', type: 'string', isRequired: true }],
        events: [fill, ...EVENTS.slice(1)],
      },
    });
    expect(JSON.stringify(log)).not.toContain('zebra-77');
  });

  it('masks the default of an input a sensitive field was filled from', () => {
    const fill: RecordingEvent = {
      ...FILL,
      value: { kind: 'input', name: 'code' },
    };
    const log = buildRunLog({
      ...input({ results: [{ ...echo, value: 'saw zebra-77' }] }),
      recording: {
        ...input().recording,
        inputs: [
          {
            name: 'code',
            type: 'string',
            isRequired: false,
            default: 'zebra-77',
          },
        ],
        events: [fill, ...EVENTS.slice(1)],
      },
    });
    expect(JSON.stringify(log.results)).not.toContain('zebra-77');
  });

  it('drops an undeclared, mistyped or repeated result with one warning', () => {
    const log = buildRunLog(
      input({
        results: [
          echo,
          { ...echo, value: 'second' },
          resultRecord({ name: 'other', step: 1 }),
          { ...total, type: 'string', value: 'x' },
        ],
      }),
    );
    expect(log.results?.map((each) => each.name)).toEqual(['echo']);
    expect(log.warnings).toHaveLength(1);
  });

  it('marks the results of a failed run as partial', () => {
    const log = buildRunLog(input({ outcome: 'failed', results: [total] }));
    expect(log.isPartial).toBe(true);
  });

  it('adds no results to a recording that declares none', () => {
    const plain = input();
    const log = buildRunLog({
      ...plain,
      recording: { ...plain.recording, events: [FILL] },
    });
    expect(log).not.toHaveProperty('results');
  });

  it('still reads a version 1 log', () => {
    const log = buildRunLog(input());
    expect(summarizeRunLog({ ...log, version: 1 })).not.toBeNull();
    expect(summarizeRunLog({ ...log, version: 3 })).toBeNull();
  });
});
