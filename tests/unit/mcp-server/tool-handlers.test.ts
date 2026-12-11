import { describe, expect, it, vi } from 'vitest';

import type {
  RecorderTools,
  ReplayRequest,
  RunSummary,
} from '../../../src/mcp-server/application/ports/recorder-tools.ts';
import { ToolFailure } from '../../../src/mcp-server/application/tool-failure.ts';
import { createToolHandlers } from '../../../src/mcp-server/application/tool-handlers.ts';

const SIGNAL = new AbortController().signal;

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    runId: '2026-12-09T10-00-00-000Z',
    slug: 'login',
    name: 'Login',
    outcome: 'succeeded',
    startedAt: '2026-12-09T10:00:00.000Z',
    durationMs: 1200,
    warnings: [],
    errorMessage: null,
    failedStep: null,
    isBlocked: false,
    runFolder: '/runs/2026-12-09T10-00-00-000Z',
    inputs: {},
    steps: { total: 4, done: 4, skipped: 0, notRun: 0 },
    skippedSteps: [],
    notFound: null,
    ...overrides,
  };
}

interface FakeTools extends RecorderTools {
  readonly requests: ReplayRequest[];
  /** Ends the oldest replay still running, once it has started. */
  finishReplay(result: RunSummary): Promise<void>;
}

function fakeTools(overrides: Partial<RecorderTools> = {}): FakeTools {
  const requests: ReplayRequest[] = [];
  const finishers: ((result: RunSummary) => void)[] = [];
  return {
    requests,
    finishReplay: async (result) => {
      await vi.waitFor(() => {
        expect(finishers.length).toBeGreaterThan(0);
      });
      finishers.shift()?.(result);
    },
    listRecordings: () =>
      Promise.resolve([
        {
          slug: 'login',
          name: 'Login',
          isReadable: true,
          stepCount: 4,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        {
          slug: 'broken',
          name: null,
          isReadable: false,
          stepCount: null,
          createdAt: null,
        },
      ]),
    findRecording: (query) =>
      Promise.resolve(
        query === 'Login' || query === 'login'
          ? { kind: 'found', slug: 'login' }
          : { kind: 'not-found' },
      ),
    describeRecording: (slug) =>
      Promise.resolve({
        slug,
        name: 'Login',
        schemaVersion: 2,
        startUrl: 'https://example.com/login',
        inputs: [],
        inputSchema: { type: 'object', properties: {} },
        stepCount: 1,
        steps: [
          {
            index: 0,
            kind: 'goto',
            target: 'https://example.com/login',
            depth: 0,
            parent: null,
            branch: null,
            detail: null,
          },
        ],
        isTruncated: false,
      }),
    viewRecording: (slug) =>
      Promise.resolve({
        slug,
        name: 'Login',
        revision: '9f2c4e1a7b3d5e60',
        schemaVersion: 2,
        startUrl: null,
        inputs: [],
        durationMs: 10,
        events: [{ index: 0, kind: 'reload', offsetMs: 0, pageId: 'page1' }],
      }),
    replay: (_slug, request) => {
      requests.push(request);
      return new Promise((resolve) => {
        finishers.push(resolve);
      });
    },
    inspectPage: () => Promise.reject(new Error('unused')),
    lastRun: () => Promise.resolve(null),
    ...overrides,
  };
}

async function expectFailed(
  pending: Promise<unknown>,
  expected: { readonly message: RegExp; readonly summary: string },
): Promise<void> {
  const error: unknown = await pending.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ToolFailure);
  expect((error as ToolFailure).message).toMatch(expected.message);
  expect((error as ToolFailure).summary).toBe(expected.summary);
}

describe('src/mcp-server/application/tool-handlers.ts', () => {
  it('lists the recordings and counts them', async () => {
    const handlers = createToolHandlers(fakeTools());

    const handled = await handlers.run({ tool: 'list_recordings' }, SIGNAL);

    expect(handled.structured['recordings']).toHaveLength(2);
    expect(handled.summary).toBe('2 recordings');
  });

  it('describes a recording found by its name', async () => {
    const handlers = createToolHandlers(fakeTools());

    const handled = await handlers.run(
      { tool: 'describe_recording', recording: 'Login' },
      SIGNAL,
    );

    expect(handled.structured).toMatchObject({ slug: 'login', stepCount: 1 });
    expect(handled.summary).toBe('login');
  });

  it('returns the full view of a recording found by its name', async () => {
    const handled = await createToolHandlers(fakeTools()).run(
      { tool: 'get_recording', recording: 'Login' },
      SIGNAL,
    );

    expect(handled.structured).toMatchObject({
      slug: 'login',
      revision: '9f2c4e1a7b3d5e60',
      events: [{ index: 0, kind: 'reload' }],
    });
    expect(handled.summary).toBe('login: full view');
  });

  it('passes on why a recording cannot be viewed, safely', async () => {
    const tools = fakeTools({
      viewRecording: () =>
        Promise.reject(new Error('The recording "login" is too large.')),
    });

    await expectFailed(
      createToolHandlers(tools).run(
        { tool: 'get_recording', recording: 'login' },
        SIGNAL,
      ),
      { message: /too large/u, summary: 'login: unreadable' },
    );
  });

  it('returns the editing guide without looking for a recording', async () => {
    const tools = fakeTools({
      findRecording: () => Promise.reject(new Error('not called')),
    });

    const handled = await createToolHandlers(tools).run(
      { tool: 'get_editing_guide' },
      SIGNAL,
    );

    expect(handled.structured['guide']).toEqual(
      expect.stringContaining('pick-first'),
    );
    expect(handled.summary).toBe('editing guide');
  });

  it('says how to find a recording it cannot match, without logging the query', async () => {
    const handlers = createToolHandlers(fakeTools());

    await expectFailed(
      handlers.run({ tool: 'describe_recording', recording: 'Nope' }, SIGNAL),
      {
        message: /No recording matches "Nope".*list_recordings/u,
        summary: 'unknown recording',
      },
    );
  });

  it('lists the slugs of an ambiguous name', async () => {
    const tools = fakeTools({
      findRecording: () =>
        Promise.resolve({ kind: 'ambiguous', slugs: ['login', 'login-2'] }),
    });

    await expectFailed(
      createToolHandlers(tools).run(
        { tool: 'get_last_run', recording: 'Login' },
        SIGNAL,
      ),
      { message: /login, login-2/u, summary: 'ambiguous recording' },
    );
  });

  it('passes on a description failure with its safe message', async () => {
    const tools = fakeTools({
      describeRecording: () =>
        Promise.reject(new Error('The recording file could not be read.')),
    });

    await expectFailed(
      createToolHandlers(tools).run(
        { tool: 'describe_recording', recording: 'login' },
        SIGNAL,
      ),
      { message: /could not be read/u, summary: 'login: unreadable' },
    );
  });

  describe('replay', () => {
    const replayArgs = {
      tool: 'replay_recording',
      recording: 'login',
      isHeadless: true,
      timing: 'human',
      inputs: { from: '2027-02-01', pin: 'secret-pin' },
    } as const;

    it('returns the shared run result of a successful run', async () => {
      const tools = fakeTools();
      const pending = createToolHandlers(tools).run(replayArgs, SIGNAL);
      await tools.finishReplay(summary());

      const handled = await pending;

      expect(handled.structured).toStrictEqual({
        schemaVersion: 1,
        runId: '2026-12-09T10-00-00-000Z',
        slug: 'login',
        name: 'Login',
        status: 'succeeded',
        startedAt: '2026-12-09T10:00:00.000Z',
        durationMs: 1200,
        output: {},
        warnings: [],
        error: null,
        runFolder: '/runs/2026-12-09T10-00-00-000Z',
        inputs: {},
        steps: { total: 4, done: 4, skipped: 0, notRun: 0 },
        skippedSteps: [],
      });
      expect(tools.requests).toStrictEqual([
        {
          isHeadless: true,
          timing: 'human',
          inputs: { from: '2027-02-01', pin: 'secret-pin' },
          signal: SIGNAL,
        },
      ]);
    });

    it('counts the inputs in the activity summary and never shows them', async () => {
      const tools = fakeTools();
      const pending = createToolHandlers(tools).run(replayArgs, SIGNAL);
      await tools.finishReplay(
        summary({ inputs: { from: '2027-02-01', pin: '•••' } }),
      );

      const handled = await pending;

      expect(handled.summary).toBe('login: succeeded, 2 inputs');
      expect(handled.structured['inputs']).toStrictEqual({
        from: '2027-02-01',
        pin: '•••',
      });
      expect(JSON.stringify(handled)).not.toContain('secret-pin');
    });

    it('reports the steps skipped and the ones that never ran', async () => {
      const tools = fakeTools();
      const pending = createToolHandlers(tools).run(replayArgs, SIGNAL);
      await tools.finishReplay(
        summary({
          steps: { total: 9, done: 6, skipped: 2, notRun: 1 },
          skippedSteps: [3, 4],
        }),
      );

      const handled = await pending;

      expect(handled.structured).toMatchObject({
        steps: { total: 9, done: 6, skipped: 2, notRun: 1 },
        skippedSteps: [3, 4],
      });
    });

    it('tells nothing found from a broken step, naming the step', async () => {
      const step = { index: 2, kind: 'repeat', target: 'slot buttons' };
      const cases = [
        ['none-found', 'No candidate matched.'],
        ['exhausted', 'Step 2 repeated 12 times.'],
      ] as const;
      for (const [code, message] of cases) {
        const tools = fakeTools();
        const pending = createToolHandlers(tools).run(replayArgs, SIGNAL);
        await tools.finishReplay(
          summary({
            outcome: 'failed',
            errorMessage: message,
            failedStep: step,
            notFound: code,
          }),
        );

        const handled = await pending;

        expect(handled.structured['error']).toStrictEqual({
          code,
          message,
          step,
        });
        expect(handled.summary).toBe('login: failed at step 3, 2 inputs');
      }
    });

    it('names the failed step of a run that ran and failed', async () => {
      const tools = fakeTools();
      const pending = createToolHandlers(tools).run(replayArgs, SIGNAL);
      const step = { index: 3, kind: 'click', target: 'Send button' };
      await tools.finishReplay(
        summary({
          outcome: 'failed',
          errorMessage: 'Timeout.',
          failedStep: step,
        }),
      );

      const handled = await pending;

      expect(handled.structured).toMatchObject({
        status: 'failed',
        output: null,
        error: { code: 'step-failed', message: 'Timeout.', step },
      });
      expect(handled.summary).toBe('login: failed at step 4, 2 inputs');
    });

    it('tells a block, a failure without a step and a cancellation apart', async () => {
      const cases = [
        [summary({ outcome: 'failed', isBlocked: true }), 'blocked'],
        [summary({ outcome: 'failed' }), 'replay-failed'],
        [summary({ outcome: 'cancelled' }), 'cancelled'],
      ] as const;
      for (const [result, code] of cases) {
        const tools = fakeTools();
        const pending = createToolHandlers(tools).run(replayArgs, SIGNAL);
        await tools.finishReplay(result);

        const handled = await pending;

        expect(handled.structured['error']).toMatchObject({ code, step: null });
        expect(
          (handled.structured['error'] as { message: string }).message,
        ).not.toBe('');
      }
    });

    it('runs one replay at a time per server process', async () => {
      const tools = fakeTools();
      const handlers = createToolHandlers(tools);
      const first = handlers.run(replayArgs, SIGNAL);
      await vi.waitFor(() => {
        expect(tools.requests).toHaveLength(1);
      });

      await expectFailed(handlers.run(replayArgs, SIGNAL), {
        message: /already running in this server process/u,
        summary: 'replay already running',
      });
      await tools.finishReplay(summary());
      await first;
      const second = handlers.run(replayArgs, SIGNAL);
      await tools.finishReplay(summary({ outcome: 'cancelled' }));
      await expect(second).resolves.toMatchObject({
        summary: 'login: cancelled, 2 inputs',
      });
    });

    it('reports a replay that could not start and frees the slot', async () => {
      let attempts = 0;
      const tools = fakeTools({
        replay: () => {
          attempts += 1;
          return Promise.reject(new Error('Chromium is not installed.'));
        },
      });
      const handlers = createToolHandlers(tools);

      await expectFailed(handlers.run(replayArgs, SIGNAL), {
        message: /Chromium is not installed/u,
        summary: 'login: could not start, 2 inputs',
      });
      await expectFailed(handlers.run(replayArgs, SIGNAL), {
        message: /Chromium/u,
        summary: 'login: could not start, 2 inputs',
      });
      expect(attempts).toBe(2);
    });
  });

  describe('last run', () => {
    it('says a recording never ran', async () => {
      const handled = await createToolHandlers(fakeTools()).run(
        { tool: 'get_last_run', recording: 'login' },
        SIGNAL,
      );

      expect(handled.structured).toStrictEqual({ run: null });
      expect(handled.summary).toBe('login: no run');
    });

    it('returns the newest run in the shared result shape', async () => {
      const tools = fakeTools({
        lastRun: () => Promise.resolve(summary({ outcome: 'failed' })),
      });

      const handled = await createToolHandlers(tools).run(
        { tool: 'get_last_run', recording: 'login' },
        SIGNAL,
      );

      expect(handled.structured['run']).toMatchObject({
        schemaVersion: 1,
        status: 'failed',
        error: { code: 'replay-failed' },
      });
      expect(handled.summary).toBe('login: last run failed');
      expect(handled.structured['run']).toMatchObject({
        inputs: {},
        steps: { total: 4, done: 4, skipped: 0, notRun: 0 },
        skippedSteps: [],
      });
    });
  });
});
