import { describe, expect, it, vi } from 'vitest';

import type {
  RecorderTools,
  ReplayRequest,
  RunSummary,
} from '../../../src/mcp-server/application/ports/recorder-tools.ts';
import {
  ToolFailure,
  createToolHandlers,
} from '../../../src/mcp-server/application/tool-handlers.ts';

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
        startUrl: 'https://example.com/login',
        stepCount: 1,
        steps: [
          { index: 0, kind: 'goto', target: 'https://example.com/login' },
        ],
        isTruncated: false,
      }),
    replay: (_slug, request) => {
      requests.push(request);
      return new Promise((resolve) => {
        finishers.push(resolve);
      });
    },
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
      });
      expect(handled.summary).toBe('login: succeeded');
      expect(tools.requests).toStrictEqual([
        { isHeadless: true, timing: 'human', signal: SIGNAL },
      ]);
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
      expect(handled.summary).toBe('login: failed at step 4');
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
        summary: 'login: cancelled',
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
        summary: 'login: could not start',
      });
      await expectFailed(handlers.run(replayArgs, SIGNAL), {
        message: /Chromium/u,
        summary: 'login: could not start',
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
    });
  });
});
