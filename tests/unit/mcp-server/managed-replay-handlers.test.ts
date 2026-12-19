import { describe, expect, it, vi } from 'vitest';

import type {
  ManagedReplayStatus,
  RecorderTools,
} from '../../../src/mcp-server/application/ports/recorder-tools.ts';
import { ToolFailure } from '../../../src/mcp-server/application/tool-failure.ts';
import { createToolHandlers } from '../../../src/mcp-server/application/tool-handlers.ts';
import { unusedEditor } from '../../support/edit-fakes.ts';

const SIGNAL = new AbortController().signal;
const CALLER = 'Test Client';
const MANAGED_STATUS: ManagedReplayStatus = {
  sessionId: 'session-123',
  recordingSlug: 'login',
  status: 'paused',
  pausedStep: 2,
  steps: { total: 4, done: 1, skipped: 1, notRun: 2 },
};
const START_ARGS = {
  tool: 'start_managed_replay',
  recording: 'Login',
  maxRepeatBodies: 15,
  minimumIntervalMs: 60_000,
  inputs: {},
} as const;

function toolsWith(overrides: Partial<RecorderTools> = {}): RecorderTools {
  const unused = (): Promise<never> => Promise.reject(new Error('unused'));
  return {
    listRecordings: () => Promise.resolve([]),
    findRecording: (query) =>
      Promise.resolve(
        query === 'Login' || query === 'login'
          ? { kind: 'found', slug: 'login' }
          : { kind: 'not-found' },
      ),
    describeRecording: unused,
    viewRecording: unused,
    replay: unused,
    inspectPage: unused,
    lastRun: () => Promise.resolve(null),
    cloneRecording: (slug, name) =>
      Promise.resolve({ slug: `${slug}-copy`, name, stepCount: 4 }),
    startManagedReplay: () => Promise.resolve(MANAGED_STATUS),
    getManagedReplayStatus: () => Promise.resolve(MANAGED_STATUS),
    continueManagedReplay: () => Promise.resolve(MANAGED_STATUS),
    cancelManagedReplay: () =>
      Promise.resolve({
        ...MANAGED_STATUS,
        status: 'cancelled' as const,
        pausedStep: null,
      }),
    dispose: () => Promise.resolve(),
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

describe('src/mcp-server/application/tool-handlers.ts for managed replay', () => {
  it('clones through the library and returns only safe identity metadata', async () => {
    const clone = vi.fn(() =>
      Promise.resolve({
        slug: 'cita-huella-auto',
        name: 'Cita Huella auto',
        stepCount: 41,
      }),
    );
    const handlers = createToolHandlers(
      toolsWith({ cloneRecording: clone }),
      unusedEditor,
    );

    const result = await handlers.run(
      { tool: 'clone_recording', recording: 'Login', name: 'Cita Huella auto' },
      SIGNAL,
      CALLER,
    );

    expect(clone).toHaveBeenCalledWith('login', 'Cita Huella auto');
    expect(result.structured).toEqual({
      slug: 'cita-huella-auto',
      name: 'Cita Huella auto',
      stepCount: 41,
    });
  });

  it('wraps clone and managed-start failures with stable client errors', async () => {
    const handlers = createToolHandlers(
      toolsWith({
        cloneRecording: () => Promise.reject(new Error('clone unavailable')),
        startManagedReplay: () => Promise.reject(new Error('launch failed')),
      }),
      unusedEditor,
    );

    await expectFailed(
      handlers.run(
        { tool: 'clone_recording', recording: 'Login', name: 'Copy' },
        SIGNAL,
        CALLER,
      ),
      { message: /clone unavailable/u, summary: 'recording clone failed' },
    );
    await expectFailed(handlers.run(START_ARGS, SIGNAL, CALLER), {
      message: /launch failed/u,
      summary: 'managed replay could not start',
    });
  });

  it('starts a guarded replay without returning input values', async () => {
    const start = vi.fn(() => Promise.resolve(MANAGED_STATUS));
    const handlers = createToolHandlers(
      toolsWith({ startManagedReplay: start }),
      unusedEditor,
    );
    const args = {
      ...START_ARGS,
      maxRepeatBodies: 12,
      minimumIntervalMs: 90_000,
      inputs: { date: '2027-01-24' },
    };

    const result = await handlers.run(args, SIGNAL, CALLER);

    expect(start).toHaveBeenCalledWith('login', {
      maxRepeatBodies: 12,
      minimumIntervalMs: 90_000,
      inputs: { date: '2027-01-24' },
      signal: SIGNAL,
    });
    expect(result.structured).toEqual(MANAGED_STATUS);
    expect(JSON.stringify(result)).not.toContain('2027-01-24');
  });

  it('routes status, continue and cancel by opaque session ID', async () => {
    const getStatus = vi.fn(() => Promise.resolve(MANAGED_STATUS));
    const continueSession = vi.fn(() => Promise.resolve(MANAGED_STATUS));
    const cancelSession = vi.fn(() =>
      Promise.resolve({
        ...MANAGED_STATUS,
        status: 'cancelled' as const,
        pausedStep: null,
      }),
    );
    const handlers = createToolHandlers(
      toolsWith({
        getManagedReplayStatus: getStatus,
        continueManagedReplay: continueSession,
        cancelManagedReplay: cancelSession,
      }),
      unusedEditor,
    );

    await handlers.run(
      { tool: 'get_managed_replay_status', sessionId: 'session-123' },
      SIGNAL,
      CALLER,
    );
    await handlers.run(
      { tool: 'continue_managed_replay', sessionId: 'session-123' },
      SIGNAL,
      CALLER,
    );
    await handlers.run(
      { tool: 'cancel_managed_replay', sessionId: 'session-123' },
      SIGNAL,
      CALLER,
    );

    expect(getStatus).toHaveBeenCalledWith('session-123');
    expect(continueSession).toHaveBeenCalledWith('session-123');
    expect(cancelSession).toHaveBeenCalledWith('session-123');
  });

  it('blocks one-shot replay during a managed session', async () => {
    const handlers = createToolHandlers(toolsWith(), unusedEditor);
    await handlers.run(START_ARGS, SIGNAL, CALLER);

    await expect(
      handlers.run(
        {
          tool: 'replay_recording',
          recording: 'login',
          isHeadless: true,
          timing: 'recorded',
          inputs: {},
        },
        SIGNAL,
        CALLER,
      ),
    ).rejects.toBeInstanceOf(ToolFailure);
  });

  it('clears its reservation when a session completes or is cancelled', async () => {
    const start = vi.fn(() => Promise.resolve(MANAGED_STATUS));
    const getStatus = vi.fn(() =>
      Promise.resolve({
        ...MANAGED_STATUS,
        status: 'succeeded' as const,
        pausedStep: null,
      }),
    );
    const cancel = vi.fn(() =>
      Promise.resolve({
        ...MANAGED_STATUS,
        status: 'cancelled' as const,
        pausedStep: null,
      }),
    );
    const handlers = createToolHandlers(
      toolsWith({
        startManagedReplay: start,
        getManagedReplayStatus: getStatus,
        cancelManagedReplay: cancel,
      }),
      unusedEditor,
    );

    await handlers.run(START_ARGS, SIGNAL, CALLER);
    await handlers.run(START_ARGS, SIGNAL, CALLER);
    await handlers.run(
      { tool: 'cancel_managed_replay', sessionId: 'session-123' },
      SIGNAL,
      CALLER,
    );
    await handlers.run(START_ARGS, SIGNAL, CALLER);

    expect(getStatus).toHaveBeenCalledWith('session-123');
    expect(cancel).toHaveBeenCalledWith('session-123');
    expect(start).toHaveBeenCalledTimes(3);
  });

  it('keeps the session reserved if status fails and wraps status errors', async () => {
    const handlers = createToolHandlers(
      toolsWith({
        getManagedReplayStatus: () =>
          Promise.reject(new Error('status unavailable')),
      }),
      unusedEditor,
    );
    await handlers.run(START_ARGS, SIGNAL, CALLER);

    await expectFailed(handlers.run(START_ARGS, SIGNAL, CALLER), {
      message: /still active/u,
      summary: 'managed replay active',
    });
    await expectFailed(
      handlers.run(
        { tool: 'get_managed_replay_status', sessionId: 'session-123' },
        SIGNAL,
        CALLER,
      ),
      {
        message: /status unavailable/u,
        summary: 'managed replay status failed',
      },
    );
  });
});
