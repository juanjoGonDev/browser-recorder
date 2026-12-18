import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import type { LaunchedReplay } from '../../../src/composition/launch-replay.ts';
import {
  abortableSpawner,
  createMcpRecorderTools,
} from '../../../src/composition/mcp-recorder-tools.ts';
import type {
  ProcessSpawner,
  SpawnedProcess,
} from '../../../src/replay/application/ports/process-spawner.ts';
import type { LiveReplay } from '../../../src/replay/application/replay-runner.ts';
import {
  createReplayProgress,
  type ReplayProgress,
} from '../../../src/replay/domain/replay-progress.ts';
import type { LatestRun } from '../../../src/replay-run-log/application/run-log-service.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import type { FillValue } from '../../../src/shared/domain/recording-inputs.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  ACCEPT_TARGET,
  clickAt,
  passwordFill,
  recordingWith,
  visibleIf,
} from '../../support/tui-fixtures.ts';

const SECRET = 'hunter2-secret';
/** In addresses only, never typed: only cutting the query hides them. */
const UNTYPED_TOKEN = 'session-never-typed-77';
const FRAGMENT_TOKEN = 'fragment-never-typed-88';
const NOW = new Date('2026-12-09T10:00:00.000Z');
const SIGNAL = new AbortController().signal;

function typed(value: string): RecordingEvent {
  return {
    kind: 'fill',
    offsetMs: 500,
    pageId: 'page1',
    target: {
      locator: { kind: 'label', text: 'Search' },
      nth: null,
      framePath: [],
      description: 'Search',
    },
    value,
    isSensitive: false,
  };
}

const RECORDING: Recording = {
  ...recordingWith([
    {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: `https://shop.test/search?q=${SECRET}&session=${UNTYPED_TOKEN}#access_token=${FRAGMENT_TOKEN}`,
    },
    typed(SECRET),
    passwordFill(800, 'p4ssw0rd-value'),
    clickAt(1000, 'Send'),
  ]),
  startUrl: `https://shop.test/start?token=${UNTYPED_TOKEN}#${FRAGMENT_TOKEN}`,
};

const TEMPLATE_SECRET = 'tpl-secret-4411';

function sensitiveFill(value: FillValue): RecordingEvent {
  const fill = passwordFill(0, '');
  if (fill.kind !== 'fill') throw new Error('Expected a fill.');
  return { ...fill, value };
}

/** Steps 0..7 in run order: if, then, else, repeat, body, pick-first, fill. */
const WORKFLOW_EVENTS: readonly RecordingEvent[] = [
  clickAt(0, 'Open'),
  visibleIf(
    100,
    [sensitiveFill({ kind: 'template', text: `${TEMPLATE_SECRET}-{pin}` })],
    [sensitiveFill({ kind: 'input', name: 'pin' })],
  ),
  {
    kind: 'repeat',
    offsetMs: 200,
    pageId: 'page1',
    until: {
      predicate: { kind: 'element', target: ACCEPT_TARGET, state: 'visible' },
      windowMs: 5000,
    },
    maxIterations: 3,
    ifExhausted: 'fail',
    body: [clickAt(300, 'Next month')],
  },
  {
    kind: 'pick-first',
    offsetMs: 400,
    pageId: 'page1',
    target: ACCEPT_TARGET,
    where: { kind: 'element', state: 'enabled' },
    action: { kind: 'fill', value: `${TEMPLATE_SECRET}-literal` },
    windowMs: 1000,
    maxCandidates: 5,
    ifNone: 'fail',
  },
];

interface FakeLive {
  readonly launched: LaunchedReplay;
  finish(progress: Partial<ReplayProgress>): void;
  /** Deletes the profile copy: until then the run is not over. */
  release(): void;
  readonly cancels: number[];
}

function fakeLaunch(
  runDirectory: string | null = '/lib/checkout-flow/runs/R1',
  options: { readonly isReleasedByHand?: boolean } = {},
): FakeLive {
  let finish: (progress: ReplayProgress) => void = () => undefined;
  let release: () => void = () => undefined;
  const cancels: number[] = [];
  const finished = new Promise<ReplayProgress>((resolve) => {
    finish = resolve;
  });
  const byHand = new Promise<void>((resolve) => {
    release = resolve;
  });
  const live: LiveReplay = {
    isSpawned: true,
    subscribe: () => () => undefined,
    answerDialog: () => undefined,
    cancel: () => {
      cancels.push(1);
      finish({ ...createReplayProgress([0, 0, 0, 0]), status: 'cancelled' });
      return Promise.resolve();
    },
    finished,
  };
  return {
    launched: {
      recording: RECORDING,
      live,
      warnings: ['The profile is copied.'],
      released:
        options.isReleasedByHand === true
          ? finished.then(() => byHand)
          : finished.then(() => undefined),
      runDirectory,
    },
    finish: (progress) => {
      finish({ ...createReplayProgress([0, 0, 0, 0]), ...progress });
    },
    release,
    cancels,
  };
}

function tools(
  options: {
    readonly launch?: () => Promise<LaunchedReplay>;
    readonly latest?: LatestRun | null;
    readonly load?: () => Promise<Recording>;
  } = {},
) {
  const launches: unknown[] = [];
  const created = createMcpRecorderTools({
    library: {
      list: () =>
        Promise.resolve([
          {
            kind: 'valid',
            summary: {
              slug: 'checkout-flow',
              name: 'Checkout flow',
              startUrl: null,
              createdAt: '2026-10-05T12:30:00.000Z',
              durationMs: 60_000,
              stepCount: 4,
              browser: RECORDING.browser,
            },
          },
          { kind: 'invalid', slug: 'broken', reason: 'bad json' },
        ]),
      load: options.load ?? (() => Promise.resolve(RECORDING)),
    },
    launch: (slug, launchOptions, signal) => {
      launches.push({ slug, ...launchOptions, signal });
      return options.launch?.() ?? Promise.reject(new Error('no launch'));
    },
    inspect: () => Promise.reject(new Error('no inspection')),
    runLog: { latestRun: () => Promise.resolve(options.latest ?? null) },
    isHeadlessForced: false,
    now: () => NOW,
    today: () => '2026-12-09',
  });
  return { tools: created, launches };
}

describe('src/composition/mcp-recorder-tools.ts', () => {
  it('lists readable and unreadable recordings', async () => {
    await expect(tools().tools.listRecordings()).resolves.toStrictEqual([
      {
        slug: 'checkout-flow',
        name: 'Checkout flow',
        isReadable: true,
        stepCount: 4,
        createdAt: '2026-10-05T12:30:00.000Z',
      },
      {
        slug: 'broken',
        name: null,
        isReadable: false,
        stepCount: null,
        createdAt: null,
      },
    ]);
  });

  it('finds a recording by its name, ignoring case', async () => {
    await expect(
      tools().tools.findRecording('CHECKOUT FLOW'),
    ).resolves.toStrictEqual({ kind: 'found', slug: 'checkout-flow' });
    await expect(tools().tools.findRecording('other')).resolves.toStrictEqual({
      kind: 'not-found',
    });
  });

  it('describes the steps without a typed value, a password or a query', async () => {
    const description = await tools().tools.describeRecording('checkout-flow');

    expect(description).toMatchObject({
      slug: 'checkout-flow',
      name: 'Checkout flow',
      startUrl: 'https://shop.test/start',
      stepCount: 4,
      isTruncated: false,
    });
    expect(description.steps.map((step) => step.kind)).toStrictEqual([
      'goto',
      'fill',
      'fill',
      'click',
    ]);
    expect(description.steps[0].target).toContain('https://shop.test/search');
    expect(description.steps[3].target).toBe('Send');
    const text = JSON.stringify(description);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('p4ssw0rd-value');
    expect(text).not.toContain(UNTYPED_TOKEN);
    expect(text).not.toContain(FRAGMENT_TOKEN);
  });

  it('describes an if, a repeat and a pick-first in run order without a secret', async () => {
    const description = await tools({
      load: () => Promise.resolve(recordingWith(WORKFLOW_EVENTS)),
    }).tools.describeRecording('checkout-flow');

    expect(description.stepCount).toBe(7);
    expect(description.steps.map((step) => step.kind)).toStrictEqual([
      'click',
      'if',
      'fill',
      'fill',
      'repeat',
      'click',
      'pick-first',
    ]);
    expect(description.steps.map((step) => step.index)).toStrictEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
    expect(description.steps[3].target).toContain('{pin}');
    expect(JSON.stringify(description)).not.toContain(TEMPLATE_SECRET);
  });

  it('places each step in its branch and details the workflow steps', async () => {
    const description = await tools({
      load: () => Promise.resolve(recordingWith(WORKFLOW_EVENTS)),
    }).tools.describeRecording('checkout-flow');

    expect(
      description.steps.map((step) => [
        step.index,
        step.depth,
        step.parent,
        step.branch,
      ]),
    ).toStrictEqual([
      [0, 0, null, null],
      [1, 0, null, null],
      [2, 1, 1, 'then'],
      [3, 1, 1, 'else'],
      [4, 0, null, null],
      [5, 1, 4, 'body'],
      [6, 0, null, null],
    ]);
    const details = description.steps.map((step) => step.detail);
    expect(details[0]).toBeNull();
    expect(details[1]).toContain('within 5 s');
    expect(details[3]).toBe('Password ← {pin}');
    expect(details[4]).toContain('at most 3 times');
    expect(details[6]).toContain('first of button "Accept" where');
    expect(JSON.stringify(details)).not.toContain(TEMPLATE_SECRET);
  });

  it('describes the schema version, the inputs and their schema', async () => {
    const withInputs: Recording = {
      ...recordingWith([clickAt(0, 'Send')]),
      schemaVersion: 3,
      inputs: [
        {
          name: 'from',
          type: 'date',
          isRequired: false,
          default: { kind: 'relative', days: 1 },
        },
        { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
      ],
    };

    const description = await tools({
      load: () => Promise.resolve(withInputs),
    }).tools.describeRecording('checkout-flow');

    expect(description.schemaVersion).toBe(3);
    expect(description.inputs).toStrictEqual(withInputs.inputs);
    expect(description.inputSchema).toMatchObject({
      required: ['pin'],
      properties: { from: { default: '+1' }, pin: { writeOnly: true } },
    });
  });

  it('describes a recording without inputs as taking none', async () => {
    const description = await tools().tools.describeRecording('checkout-flow');

    expect(description).toMatchObject({
      schemaVersion: 2,
      inputs: [],
      inputSchema: { properties: {} },
    });
  });

  describe('viewRecording', () => {
    it('returns the masked tree with a revision of the content as read', async () => {
      const view = await tools().tools.viewRecording('checkout-flow');

      expect(view.revision).toMatch(/^[0-9a-f]{16}$/u);
      expect(view.revision).toBe(
        createHash('sha256')
          .update(JSON.stringify(RECORDING))
          .digest('hex')
          .slice(0, 16),
      );
      expect(view.slug).toBe('checkout-flow');
      const text = JSON.stringify(view);
      expect(text).not.toContain('p4ssw0rd-value');
      expect(text).not.toContain(UNTYPED_TOKEN);
      expect(text).not.toContain(FRAGMENT_TOKEN);
      expect(text).toContain(SECRET);
    });

    it('changes the revision when the recording changes', async () => {
      const other = recordingWith([clickAt(0, 'Other')]);

      const first = await tools().tools.viewRecording('checkout-flow');
      const second = await tools({
        load: () => Promise.resolve(other),
      }).tools.viewRecording('checkout-flow');

      expect(second.revision).not.toBe(first.revision);
    });

    it('says a recording is too large to edit over MCP', async () => {
      const long = recordingWith(
        Array.from({ length: 2001 }, (_, index) => clickAt(index, 'x')),
      );

      await expect(
        tools({ load: () => Promise.resolve(long) }).tools.viewRecording(
          'checkout-flow',
        ),
      ).rejects.toThrow('too large to edit over MCP');
    });

    it('never repeats the parser error of a damaged recording', async () => {
      const damaged = tools({
        load: () => Promise.reject(new SyntaxError(`token ${SECRET}`)),
      });

      const error: unknown = await damaged.tools
        .viewRecording('checkout-flow')
        .catch((caught: unknown) => caught);

      expect(String(error)).toContain('could not be read');
      expect(String(error)).not.toContain(SECRET);
    });
  });

  it('cuts a long recording short and says so', async () => {
    const long = recordingWith(
      Array.from({ length: 600 }, (_, index) =>
        clickAt(index, `Step ${String(index)}`),
      ),
    );
    const description = await tools({
      load: () => Promise.resolve(long),
    }).tools.describeRecording('checkout-flow');

    expect(description.steps).toHaveLength(500);
    expect(description).toMatchObject({ stepCount: 600, isTruncated: true });
  });

  it('never repeats the parser error of a damaged recording', async () => {
    const { tools: damaged } = tools({
      load: () =>
        Promise.reject(new SyntaxError(`Unexpected token "${SECRET}"`)),
    });

    const error: unknown = await damaged
      .describeRecording('checkout-flow')
      .catch((caught: unknown) => caught);

    expect(String(error)).toContain('could not be read');
    expect(String(error)).not.toContain(SECRET);
  });

  describe('replay with inputs', () => {
    const declaresInputs: Recording = {
      ...recordingWith([
        clickAt(0, 'Open'),
        clickAt(1, 'Pick'),
        clickAt(2, 'Skipped'),
        clickAt(3, 'Send'),
      ]),
      schemaVersion: 3,
      inputs: [
        {
          name: 'from',
          type: 'date',
          isRequired: false,
          default: { kind: 'relative', days: 1 },
        },
        {
          name: 'people',
          type: 'number',
          isRequired: false,
          default: 1,
          min: 1,
          max: 8,
        },
        { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
      ],
    };

    function request(inputs: Readonly<Record<string, unknown>>) {
      return {
        isHeadless: false,
        timing: 'recorded',
        inputs,
        signal: SIGNAL,
      } as const;
    }

    function rig() {
      const live = fakeLaunch();
      const launched = { ...live.launched, recording: declaresInputs };
      return {
        live,
        ...tools({
          load: () => Promise.resolve(declaresInputs),
          launch: () => Promise.resolve(launched),
        }),
      };
    }

    it('resolves the inputs and launches the replay with them', async () => {
      const { live, tools: created, launches } = rig();

      const pending = created.replay(
        'checkout-flow',
        request({ from: '2027-02-01', people: '2', pin: '1234' }),
      );
      await Promise.resolve();
      await Promise.resolve();
      live.finish({ status: 'succeeded' });
      await pending;

      expect(launches).toMatchObject([
        {
          inputs: {
            values: { from: '2027-02-01', people: 2, pin: '1234' },
            today: '2026-12-09',
          },
        },
      ]);
    });

    it('names every invalid input, one line each, before any browser starts', async () => {
      const { tools: created, launches } = rig();

      const error: unknown = await created
        .replay('checkout-flow', request({ people: 9, pin: 'secret-pin-77' }))
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(Error);
      const lines = (error as Error).message.split('\n');
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('"people"');
      const many: unknown = await created
        .replay('checkout-flow', request({ people: 9, extra: 1 }))
        .catch((caught: unknown) => caught);
      expect((many as Error).message.split('\n')).toHaveLength(3);
      expect(String(many)).not.toContain('secret-pin-77');
      expect(launches).toStrictEqual([]);
    });

    it('passes no inputs to a recording that declares none', async () => {
      const live = fakeLaunch();
      const { tools: created, launches } = tools({
        launch: () => Promise.resolve(live.launched),
      });

      const pending = created.replay('checkout-flow', request({}));
      await Promise.resolve();
      await Promise.resolve();
      live.finish({ status: 'succeeded' });
      await pending;

      expect(launches[0]).not.toHaveProperty('inputs');
    });

    it('reports the inputs masked, the step counts and the skipped steps', async () => {
      const { live, tools: created } = rig();
      const steps = createReplayProgress([0, 0, 0, 0]).steps.map((step) => ({
        ...step,
        status: step.index === 2 ? ('skipped' as const) : ('done' as const),
      }));

      const pending = created.replay(
        'checkout-flow',
        request({ from: '2027-02-01', pin: 'secret-pin-77' }),
      );
      await Promise.resolve();
      await Promise.resolve();
      live.finish({ status: 'succeeded', steps });
      const summary = await pending;

      expect(summary).toMatchObject({
        inputs: { from: '2027-02-01', people: 1, pin: '•••' },
        steps: { total: 4, done: 3, skipped: 1, notRun: 0 },
        skippedSteps: [2],
      });
      expect(JSON.stringify(summary)).not.toContain('secret-pin-77');
    });
  });

  describe('replay', () => {
    it('launches with the asked options and summarizes the run without secrets', async () => {
      const live = fakeLaunch();
      const { tools: created, launches } = tools({
        launch: () => Promise.resolve(live.launched),
      });

      const pending = created.replay('checkout-flow', {
        isHeadless: true,
        timing: 'human',
        inputs: {},
        signal: SIGNAL,
      });
      live.finish({
        status: 'failed',
        errorMessage: `Timeout filling ${SECRET}\ncall log`,
        errorStepIndex: 3,
      });
      const summary = await pending;

      expect(launches).toMatchObject([
        { slug: 'checkout-flow', isHeadless: true, timing: { kind: 'human' } },
      ]);
      expect(summary).toMatchObject({
        runId: 'R1',
        slug: 'checkout-flow',
        outcome: 'failed',
        startedAt: NOW.toISOString(),
        failedStep: { index: 3, kind: 'click', target: 'Send' },
        isBlocked: false,
        runFolder: '/lib/checkout-flow/runs/R1',
      });
      expect(summary.warnings).toContain('The profile is copied.');
      expect(summary.errorMessage).not.toContain(SECRET);
      expect(summary.errorMessage).not.toContain('call log');
    });

    it('refuses a missing required input before any browser starts', async () => {
      const needsPin: Recording = {
        ...recordingWith([clickAt(0, 'Send')]),
        inputs: [{ name: 'pin', type: 'string', isRequired: true }],
      };
      const { tools: created, launches } = tools({
        load: () => Promise.resolve(needsPin),
        launch: () => Promise.resolve(fakeLaunch().launched),
      });

      await expect(
        created.replay('checkout-flow', {
          isHeadless: false,
          timing: 'recorded',
          inputs: {},
          signal: SIGNAL,
        }),
      ).rejects.toThrow('Input "pin" is required.');
      expect(launches).toStrictEqual([]);
    });

    it('launches a recording whose inputs all have a default', async () => {
      const live = fakeLaunch();
      const withDefault: Recording = {
        ...recordingWith([clickAt(0, 'Send')]),
        inputs: [
          { name: 'people', type: 'number', isRequired: false, default: 2 },
        ],
      };
      const { tools: created, launches } = tools({
        load: () => Promise.resolve(withDefault),
        launch: () => Promise.resolve(live.launched),
      });

      const pending = created.replay('checkout-flow', {
        isHeadless: false,
        timing: 'recorded',
        inputs: {},
        signal: SIGNAL,
      });
      await Promise.resolve();
      await Promise.resolve();
      live.finish({ status: 'succeeded' });

      await expect(pending).resolves.toMatchObject({ outcome: 'succeeded' });
      expect(launches).toHaveLength(1);
    });

    it('reports a pick-first that found nothing as a failure at its step', async () => {
      const live = fakeLaunch();
      const { tools: created } = tools({
        launch: () => Promise.resolve(live.launched),
      });

      const pending = created.replay('checkout-flow', {
        isHeadless: false,
        timing: 'recorded',
        inputs: {},
        signal: SIGNAL,
      });
      live.finish({
        status: 'failed',
        exitCode: 3,
        errorMessage: 'No candidate matched.',
        errorStepIndex: 3,
        notFound: { step: 3, reason: 'none-found' },
      });

      await expect(pending).resolves.toMatchObject({
        outcome: 'failed',
        notFound: 'none-found',
        failedStep: { index: 3, kind: 'click', target: 'Send' },
      });
    });

    it('keeps an ordinary failure apart from a not-found one', async () => {
      const live = fakeLaunch();
      const { tools: created } = tools({
        launch: () => Promise.resolve(live.launched),
      });

      const pending = created.replay('checkout-flow', {
        isHeadless: false,
        timing: 'recorded',
        inputs: {},
        signal: SIGNAL,
      });
      live.finish({ status: 'failed', errorStepIndex: 3 });

      await expect(pending).resolves.toMatchObject({ notFound: null });
    });

    it('cancels the replay when the call is aborted', async () => {
      const live = fakeLaunch(null);
      const controller = new AbortController();
      const { tools: created } = tools({
        launch: () => Promise.resolve(live.launched),
      });

      const pending = created.replay('checkout-flow', {
        isHeadless: false,
        timing: 'recorded',
        inputs: {},
        signal: controller.signal,
      });
      await Promise.resolve();
      controller.abort();

      await expect(pending).resolves.toMatchObject({
        outcome: 'cancelled',
        runId: null,
        runFolder: null,
      });
      expect(live.cancels).toHaveLength(1);
    });

    it('cancels at once a replay whose call was aborted while it launched', async () => {
      const live = fakeLaunch();
      const controller = new AbortController();
      let launched: (value: LaunchedReplay) => void = () => undefined;
      const { tools: created, launches } = tools({
        launch: () =>
          new Promise((resolve) => {
            launched = resolve;
          }),
      });

      const pending = created.replay('checkout-flow', {
        isHeadless: false,
        timing: 'recorded',
        inputs: {},
        signal: controller.signal,
      });
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
      controller.abort();
      launched(live.launched);

      await expect(pending).resolves.toMatchObject({ outcome: 'cancelled' });
      expect(launches).toHaveLength(1);
      expect((launches[0] as { signal?: unknown }).signal).toBe(
        controller.signal,
      );
    });

    it('does not launch for a call aborted before it started', async () => {
      const controller = new AbortController();
      controller.abort();
      const { tools: created, launches } = tools({
        launch: () => Promise.resolve(fakeLaunch().launched),
      });

      await expect(
        created.replay('checkout-flow', {
          isHeadless: false,
          timing: 'recorded',
          inputs: {},
          signal: controller.signal,
        }),
      ).rejects.toThrow(/cancelled before the replay started/u);
      expect(launches).toStrictEqual([]);
    });

    it('answers only once the profile copy of the run is deleted', async () => {
      const live = fakeLaunch(null, { isReleasedByHand: true });
      const { tools: created } = tools({
        launch: () => Promise.resolve(live.launched),
      });
      let isAnswered = false;

      const pending = created
        .replay('checkout-flow', {
          isHeadless: false,
          timing: 'recorded',
          inputs: {},
          signal: SIGNAL,
        })
        .then((summary) => {
          isAnswered = true;
          return summary;
        });
      live.finish({ status: 'succeeded' });
      await new Promise((resolve) => {
        setImmediate(resolve);
      });

      expect(isAnswered).toBe(false);
      live.release();
      await expect(pending).resolves.toMatchObject({ outcome: 'succeeded' });
    });

    it('passes on a launch failure, except a parser error', async () => {
      const designed = tools({
        launch: () => Promise.reject(new Error('Chromium is not installed.')),
      });
      const damaged = tools({
        launch: () => Promise.reject(new SyntaxError(`token ${SECRET}`)),
      });
      const request = {
        isHeadless: false,
        timing: 'recorded',
        inputs: {},
        signal: SIGNAL,
      } as const;

      await expect(
        designed.tools.replay('checkout-flow', request),
      ).rejects.toThrow('Chromium is not installed.');
      const error: unknown = await damaged.tools
        .replay('checkout-flow', request)
        .catch((caught: unknown) => caught);
      expect(String(error)).not.toContain(SECRET);
    });
  });

  it('reads the newest saved run', async () => {
    const latest: LatestRun = {
      name: 'R9',
      path: '/lib/checkout-flow/runs/R9',
      summary: {
        slug: 'checkout-flow',
        name: 'Checkout flow',
        startedAt: '2026-12-08T10:00:00.000Z',
        durationMs: 5,
        outcome: 'succeeded',
        errorMessage: null,
        failedStep: null,
        isBlocked: false,
        warnings: [],
        inputs: { from: '2027-02-01' },
        steps: { total: 4, done: 3, skipped: 1, notRun: 0 },
        skippedSteps: [2],
        notFound: 'exhausted',
      },
    };

    await expect(
      tools({ latest }).tools.lastRun('checkout-flow'),
    ).resolves.toMatchObject({
      runId: 'R9',
      outcome: 'succeeded',
      runFolder: latest.path,
      inputs: { from: '2027-02-01' },
      steps: { total: 4, done: 3, skipped: 1, notRun: 0 },
      skippedSteps: [2],
      notFound: 'exhausted',
    });
    await expect(tools().tools.lastRun('checkout-flow')).resolves.toBeNull();
  });

  describe('abortableSpawner', () => {
    it('starts no browser once the call is aborted', () => {
      const child = {} as SpawnedProcess;
      const spawned: string[] = [];
      const spawner: ProcessSpawner = {
        spawn: (request) => {
          spawned.push(request.command);
          return child;
        },
      };
      const controller = new AbortController();
      const guarded = abortableSpawner(spawner, controller.signal);
      const request = { command: 'node', args: [], cwd: '/', env: {} };

      expect(guarded.spawn(request)).toBe(child);
      controller.abort();

      expect(() => guarded.spawn(request)).toThrow(/cancelled/u);
      expect(spawned).toStrictEqual(['node']);
    });
  });
});
