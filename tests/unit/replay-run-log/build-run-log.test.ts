import { describe, expect, it } from 'vitest';

import { buildRunLog } from '../../../src/replay-run-log/domain/build-run-log.ts';
import type { RunLogInput } from '../../../src/replay-run-log/domain/run-log.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const SAVE: Target = {
  locator: { kind: 'role', role: 'button', name: 'Save' },
  nth: null,
  framePath: [],
  description: 'Save button',
};
const PASSWORD: Target = { ...SAVE, description: 'Password' };
const BASE = { pageId: 'page1' } as const;
const SECRET = 's3cret-Value';
const LONG_LINES = 300;
const LONG_LINE_WIDTH = 60;
const PERF_STEPS = 3000;
/** The old per-string pattern took 59 s; this leaves a wide margin for CI. */
const BUILD_BOUND_MS = 2000;

const EVENTS: RecordingEvent[] = [
  {
    ...BASE,
    offsetMs: 0,
    kind: 'goto',
    url: 'https://shop.test/login?token=abc#frag',
  },
  {
    ...BASE,
    offsetMs: 400,
    kind: 'fill',
    target: PASSWORD,
    value: SECRET,
    isSensitive: true,
  },
  {
    ...BASE,
    offsetMs: 800,
    kind: 'click',
    target: SAVE,
    button: 'left',
    modifiers: [],
  },
  { ...BASE, offsetMs: 1200, kind: 'press', target: PASSWORD, key: 'p' },
];

function input(overrides: Partial<RunLogInput> = {}): RunLogInput {
  return {
    recording: {
      slug: 'demo',
      name: 'Demo',
      browser: {
        browserId: 'bundled',
        profileMode: 'ephemeral',
        sourceProfile: null,
      },
      events: EVENTS,
    },
    timing: 'recorded',
    startedAt: new Date('2026-03-05T14:07:09.123Z'),
    durationMs: 1500,
    outcome: 'succeeded',
    exitCode: 0,
    errorMessage: null,
    errorStepIndex: null,
    steps: EVENTS.map((_, index) => ({
      index,
      status: 'done',
      elapsedMs: index * 410,
      driftMs: index * 10,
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

describe('src/replay-run-log/domain/build-run-log.ts', () => {
  describe('inputs', () => {
    const inputs = {
      pin: 'pin-4321',
      people: 2,
      from: '2027-01-15',
      book: true,
    };
    const declared = (overrides: Partial<RunLogInput> = {}) => {
      const base = input(overrides);
      const from = {
        name: 'from',
        type: 'date',
        isRequired: true,
      } as const;
      return { ...base, recording: { ...base.recording, inputs: [from] } };
    };

    it('lists them with every text value masked, a day shown', () => {
      const log = buildRunLog(declared({ inputs }));
      expect(log.inputs).toStrictEqual({
        pin: '•••',
        people: 2,
        from: '2027-01-15',
        book: true,
      });
      expect(Object.keys(log).indexOf('inputs')).toBe(
        Object.keys(log).indexOf('timing') + 1,
      );
    });

    it('redacts a supplied text value wherever the run printed it, never a day', () => {
      const log = buildRunLog(
        declared({
          inputs,
          stderrTail: ['typed pin-4321 into the field on 2027-01-15'],
        }),
      );
      expect(log.stderrTail).toStrictEqual([
        'typed [redacted] into the field on 2027-01-15',
      ]);
    });

    describe.each(['abc', 'abcd'])('a supplied text value %s', (value) => {
      const query = { name: 'q', type: 'string', isRequired: true } as const;
      const run = () => {
        const base = input({
          inputs: { q: value },
          stderrTail: [`typed ${value} into the field`],
          navigations: {
            entries: [
              {
                step: 0,
                tab: 1,
                status: 200,
                method: 'GET',
                url: `https://shop.test/${value}`,
                atMs: 5,
              },
            ],
            droppedCount: 0,
          },
        });
        return buildRunLog({
          ...base,
          recording: { ...base.recording, inputs: [query] },
        });
      };

      it('is redacted from free text', () => {
        expect(run().stderrTail).toStrictEqual([
          'typed [redacted] into the field',
        ]);
      });

      it('is redacted from a navigation URL', () => {
        const [entry] = run().navigations.entries;
        expect(entry.url).not.toContain(value);
      });
    });

    it('keeps the four-character floor for text a recording typed', () => {
      const typed: RecordingEvent = {
        ...BASE,
        offsetMs: 1,
        kind: 'fill',
        target: PASSWORD,
        value: 'abc',
        isSensitive: false,
      };
      const base = input({ stderrTail: ['abc stays'] });
      const log = buildRunLog({
        ...base,
        recording: { ...base.recording, events: [typed] },
      });
      expect(log.stderrTail).toStrictEqual(['abc stays']);
    });

    it('masks a text value it finds no declaration for', () => {
      expect(buildRunLog(input({ inputs })).inputs).toMatchObject({
        from: '•••',
      });
    });

    it('leaves them out of a run without inputs', () => {
      expect(buildRunLog(input({ inputs: {} }))).not.toHaveProperty('inputs');
      expect(buildRunLog(input())).not.toHaveProperty('inputs');
    });
  });

  it('describes a passing run: version, recording, browser, timing and steps', () => {
    const log = buildRunLog(input());
    expect(log).toMatchObject({
      version: 1,
      recording: { slug: 'demo', name: 'Demo' },
      browser: { id: 'bundled', profileMode: 'ephemeral' },
      timing: 'recorded',
      startedAt: '2026-03-05T14:07:09.123Z',
      durationMs: 1500,
      outcome: 'succeeded',
      exitCode: 0,
      error: null,
      block: null,
    });
    expect(log.steps).toHaveLength(4);
    expect(log.steps[0]).toStrictEqual({
      index: 0,
      kind: 'goto',
      target: 'https://shop.test/login',
      status: 'passed',
      startedAtMs: 0,
      driftMs: 0,
    });
    expect(log.steps[2]).toMatchObject({
      kind: 'click',
      target: 'Save button',
      startedAtMs: 820,
      driftMs: 20,
    });
  });

  it('marks the running step failed, earlier ones passed and later ones not run', () => {
    const log = buildRunLog(
      input({
        outcome: 'failed',
        exitCode: 1,
        errorMessage: 'locator.click: not found\nCall log:\n  - waiting',
        errorStepIndex: 2,
        steps: [
          { index: 0, status: 'done', elapsedMs: 1, driftMs: 1 },
          { index: 1, status: 'done', elapsedMs: 400, driftMs: 0 },
          { index: 2, status: 'running', elapsedMs: 800, driftMs: 0 },
          { index: 3, status: 'pending', elapsedMs: null, driftMs: null },
        ],
      }),
    );
    expect(log.steps.map((step) => step.status)).toStrictEqual([
      'passed',
      'passed',
      'failed',
      'not-run',
    ]);
    expect(log.error).toStrictEqual({
      step: 2,
      message: 'locator.click: not found',
    });
    expect(log.steps[3]).toMatchObject({ startedAtMs: null, driftMs: null });
  });

  it('marks the running step interrupted when the run was cancelled', () => {
    const log = buildRunLog(
      input({
        outcome: 'cancelled',
        exitCode: null,
        steps: [
          { index: 0, status: 'running', elapsedMs: 1, driftMs: 1 },
          { index: 1, status: 'pending', elapsedMs: null, driftMs: null },
        ],
      }),
    );
    expect(log.steps.map((step) => step.status)).toStrictEqual([
      'interrupted',
      'not-run',
    ]);
    expect(log.error).toBeNull();
  });

  it('names a single-character key press without the character and keeps Enter', () => {
    const enter: RecordingEvent = {
      ...BASE,
      offsetMs: 1300,
      kind: 'press',
      target: PASSWORD,
      key: 'Enter',
    };
    const log = buildRunLog(
      input({
        recording: { ...input().recording, events: [...EVENTS, enter] },
        steps: [
          ...input().steps,
          { index: 4, status: 'done', elapsedMs: 1300, driftMs: 0 },
        ],
      }),
    );
    expect(log.steps[3]).toMatchObject({ kind: 'press', target: 'Password' });
    expect(log.steps[4]).toMatchObject({
      kind: 'press',
      target: 'Enter in Password',
    });
  });

  it('keeps no typed value, query token or password in any text', () => {
    const log = buildRunLog(
      input({
        outcome: 'failed',
        exitCode: 1,
        errorMessage: `page.goto: net::ERR_FAILED at https://u:pw@shop.test/cart?token=abc#frag while typing ${SECRET}`,
        errorStepIndex: 1,
        warnings: [
          `Skipped the hover: ${SECRET}`,
          'see http://shop.test/a?k=v',
        ],
        stderrTail: [`error ${SECRET}`, 'x\u001b[31m'],
      }),
    );
    const json = JSON.stringify(log);
    expect(json).not.toContain(SECRET);
    expect(json).not.toMatch(/token=abc|frag|u:pw|k=v/u);
    expect(log.error?.message).toBe(
      'page.goto: net::ERR_FAILED at https://shop.test/cart while typing [redacted]',
    );
    expect(log.warnings).toStrictEqual([
      'Skipped the hover: [redacted]',
      'see http://shop.test/a',
    ]);
    expect(log.stderrTail[1]).toBe('x·[31m');
  });

  it('blanks every line of a multi-line typed value in a single-line text', () => {
    const textarea: RecordingEvent = {
      ...BASE,
      offsetMs: 1300,
      kind: 'fill',
      target: PASSWORD,
      value: 'first-secret\r\nsecond-secret\nok',
      isSensitive: false,
    };
    const log = buildRunLog(
      input({
        recording: { ...input().recording, events: [...EVENTS, textarea] },
        stderrTail: ['x first-secret', 'second-secret y', 'say ok'],
      }),
    );
    expect(log.stderrTail).toStrictEqual([
      'x [redacted]',
      '[redacted] y',
      'say ok',
    ]);
  });

  it('blanks a typed value that contains a scheme separator before URLs are reduced', () => {
    const typed: RecordingEvent = {
      ...BASE,
      offsetMs: 1300,
      kind: 'fill',
      target: PASSWORD,
      value: 'MyPass://word',
      isSensitive: true,
    };
    const log = buildRunLog(
      input({
        recording: { ...input().recording, events: [...EVENTS, typed] },
        outcome: 'failed',
        errorMessage: 'fill failed for MyPass://word',
        errorStepIndex: 1,
      }),
    );
    expect(log.error?.message).toBe('fill failed for [redacted]');
    expect(JSON.stringify(log).toLowerCase()).not.toContain('mypass');
  });

  it('blanks a typed value echoed in navigation, request and block URLs', () => {
    const url = `https://shop.test/search/${SECRET}?q=1`;
    const encoded = `https://shop.test/q/${encodeURIComponent('s3cret Value')}`;
    const spaced: RecordingEvent = {
      ...BASE,
      offsetMs: 1300,
      kind: 'fill',
      target: PASSWORD,
      value: 's3cret Value',
      isSensitive: true,
    };
    const log = buildRunLog(
      input({
        recording: { ...input().recording, events: [...EVENTS, spaced] },
        navigations: {
          entries: [
            { step: 0, tab: 1, status: 200, method: 'GET', url, atMs: 1 },
          ],
          droppedCount: 0,
        },
        requests: {
          entries: [
            {
              step: 0,
              tab: 1,
              status: 404,
              failure: null,
              resourceType: 'xhr',
              method: 'GET',
              url: encoded,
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
      }),
    );
    const json = JSON.stringify(log);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain('s3cret%20Value');
    expect(log.navigations.entries[0]?.url).toBe(
      'https://shop.test/search/[redacted]',
    );
    expect(log.block?.url).toBe('https://shop.test/search/[redacted]');
  });

  it('keeps the origin and path of a URL whose host label equals a typed value', () => {
    const word: RecordingEvent = {
      ...BASE,
      offsetMs: 1300,
      kind: 'fill',
      target: PASSWORD,
      value: 'mail',
      isSensitive: false,
    };
    const entry = {
      step: 0,
      tab: 1,
      status: 404,
      failure: null,
      resourceType: 'xhr',
      method: 'GET',
      url: 'https://mail.example.test/inbox',
      atMs: 2,
    };
    const log = buildRunLog(
      input({
        recording: { ...input().recording, events: [...EVENTS, word] },
        navigations: {
          entries: [{ ...entry, url: entry.url }],
          droppedCount: 0,
        },
        requests: { entries: [entry], droppedCount: 0 },
      }),
    );
    expect(log.navigations.entries[0]?.url).toBe(
      'https://[redacted].example.test/inbox',
    );
    expect(log.requests.entries[0]?.url).toBe(
      'https://[redacted].example.test/inbox',
    );
  });

  it('copies the block, navigations, requests and evidence with their dropped counts', () => {
    const block = {
      step: 0,
      tab: 1,
      reason: 'signature',
      status: 200,
      vendor: 'F5',
      supportId: '123',
      url: 'https://shop.test/login',
    } as const;
    const navigation = {
      step: 0,
      tab: 1,
      status: 200,
      method: 'GET',
      url: 'https://shop.test/',
      atMs: 5,
    };
    const request = {
      step: 0,
      tab: 1,
      status: 404,
      failure: null,
      resourceType: 'script',
      method: 'GET',
      url: 'https://shop.test/a.js',
      atMs: 6,
    };
    const evidence = {
      tab: 1,
      screenshot: 'page-1.png',
      html: 'page-1.html',
      isHtmlTruncated: false,
    };
    const log = buildRunLog(
      input({
        block,
        navigations: { entries: [navigation], droppedCount: 3 },
        requests: { entries: [request], droppedCount: 7 },
        evidence: [evidence],
      }),
    );
    expect(log.block).toStrictEqual(block);
    expect(log.navigations).toStrictEqual({
      entries: [navigation],
      droppedCount: 3,
    });
    expect(log.requests).toStrictEqual({ entries: [request], droppedCount: 7 });
    expect(log.evidence).toStrictEqual([evidence]);
  });

  it('reports a crash without a message with a plain sentence', () => {
    const log = buildRunLog(
      input({ outcome: 'failed', exitCode: null, errorMessage: null }),
    );
    expect(log.error).toStrictEqual({
      step: null,
      message: 'The replay failed.',
    });
    expect(log.exitCode).toBeNull();
  });

  it('blanks a multi-line typed value of more than 11,000 characters, line by line too', () => {
    const lines = Array.from(
      { length: LONG_LINES },
      (_, index) => `line ${index} ${'q'.repeat(LONG_LINE_WIDTH)}`,
    );
    const events: RecordingEvent[] = [
      {
        ...BASE,
        offsetMs: 0,
        kind: 'fill',
        target: PASSWORD,
        value: lines.join('\n'),
        isSensitive: false,
      },
    ];
    const log = buildRunLog({
      ...input(),
      recording: { ...input().recording, events },
      steps: [],
      stderrTail: [`engine said ${lines[7] ?? ''}`, 'unrelated'],
    });
    expect(log.stderrTail).toStrictEqual([
      'engine said [redacted]',
      'unrelated',
    ]);
  });

  it('builds a 3000 fills and 3000 clicks recording within the time bound', () => {
    const events: RecordingEvent[] = Array.from(
      { length: PERF_STEPS * 2 },
      (_, index): RecordingEvent =>
        index % 2 === 0
          ? {
              ...BASE,
              offsetMs: index,
              kind: 'fill',
              target: PASSWORD,
              value: `typed value number ${index}`,
              isSensitive: false,
            }
          : {
              ...BASE,
              offsetMs: index,
              kind: 'click',
              target: SAVE,
              button: 'left',
              modifiers: [],
            },
    );
    const started = performance.now();
    const log = buildRunLog({
      ...input(),
      recording: { ...input().recording, events },
      steps: events.map((_, index) => ({
        index,
        status: 'done',
        elapsedMs: index,
        driftMs: 0,
      })),
    });
    expect(performance.now() - started).toBeLessThan(BUILD_BOUND_MS);
    expect(log.steps).toHaveLength(PERF_STEPS * 2);
  });

  it('lists branch steps in run order, keeps skipped ones skipped and blanks their typed values', () => {
    const [goto, fill, save] = EVENTS as [
      RecordingEvent,
      RecordingEvent,
      RecordingEvent,
    ];
    const branchy: RecordingEvent = {
      ...BASE,
      offsetMs: 300,
      kind: 'if',
      condition: {
        predicate: { kind: 'element', target: SAVE, state: 'visible' },
        windowMs: 1000,
      },
      then: [fill],
      else: [save],
    };
    const statuses = ['done', 'done', 'done', 'skipped'] as const;
    const log = buildRunLog(
      input({
        recording: { ...input().recording, events: [goto, branchy] },
        warnings: [`typed ${SECRET}`],
        steps: statuses.map((status, index) => ({
          index,
          status,
          elapsedMs: status === 'skipped' ? null : index * 100,
          driftMs: null,
        })),
      }),
    );
    expect(log.steps.map((step) => [step.kind, step.status])).toStrictEqual([
      ['goto', 'passed'],
      ['if', 'passed'],
      ['fill', 'passed'],
      ['click', 'skipped'],
    ]);
    expect(log.steps[1]?.target).toBe('Save button is visible within 1 s');
    expect(log.warnings).toStrictEqual(['typed [redacted]']);
  });
});
