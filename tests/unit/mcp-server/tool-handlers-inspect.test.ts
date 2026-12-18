import { describe, expect, it, vi } from 'vitest';

import type {
  InspectRequest,
  PageInspection,
} from '../../../src/mcp-server/application/ports/page-inspection.ts';
import type { RecorderTools } from '../../../src/mcp-server/application/ports/recorder-tools.ts';
import { ToolFailure } from '../../../src/mcp-server/application/tool-failure.ts';
import { unusedEditor } from '../../support/edit-fakes.ts';
import { createToolHandlers } from '../../../src/mcp-server/application/tool-handlers.ts';

const SIGNAL = new AbortController().signal;
const CALLER = 'Test Client';
const ARGS = {
  tool: 'inspect_page',
  recording: 'login',
  stopBefore: 3,
  timing: 'recorded',
  inputs: { people: 2 },
  scope: null,
} as const;

const REACHED: PageInspection = {
  isReached: true,
  step: 3,
  url: 'https://x.test/cart',
  isScoped: false,
  snapshot: '- button "Send"',
  candidates: [],
  groups: [],
};

function toolsWith(overrides: Partial<RecorderTools>): RecorderTools {
  const unused = (): Promise<never> => Promise.reject(new Error('unused'));
  return {
    listRecordings: unused,
    findRecording: (query) =>
      Promise.resolve(
        query === 'login'
          ? { kind: 'found', slug: 'login' }
          : { kind: 'not-found' },
      ),
    describeRecording: unused,
    viewRecording: unused,
    replay: unused,
    inspectPage: unused,
    lastRun: () => Promise.resolve(null),
    cloneRecording: () => unused(),
    startManagedReplay: () => unused(),
    getManagedReplayStatus: () => unused(),
    continueManagedReplay: () => unused(),
    cancelManagedReplay: () => unused(),
    dispose: () => Promise.resolve(),
    ...overrides,
  };
}

describe('src/mcp-server/application/tool-handlers.ts for inspect_page', () => {
  it('passes the request on and shows the page the run reached', async () => {
    const requests: InspectRequest[] = [];
    const handlers = createToolHandlers(
      toolsWith({
        inspectPage: (_slug, request) => {
          requests.push(request);
          return Promise.resolve(REACHED);
        },
      }),
      unusedEditor,
    );

    const handled = await handlers.run(ARGS, SIGNAL, CALLER);

    expect(requests).toStrictEqual([
      {
        stopBefore: 3,
        timing: 'recorded',
        inputs: { people: 2 },
        scope: null,
        signal: SIGNAL,
      },
    ]);
    expect(handled.structured).toMatchObject({ isReached: true, step: 3 });
    expect(handled.summary).toBe('login: step 3 reached');
  });

  it('says why the page never showed up, without a tool error', async () => {
    const handlers = createToolHandlers(
      toolsWith({
        inspectPage: () =>
          Promise.resolve({
            isReached: false,
            step: 3,
            reason: 'skipped',
            message: 'The step sits in a branch the run did not take.',
            failedStep: null,
          }),
      }),
      unusedEditor,
    );

    const handled = await handlers.run(ARGS, SIGNAL, CALLER);

    expect(handled.structured).toMatchObject({
      isReached: false,
      reason: 'skipped',
    });
    expect(handled.summary).toBe('login: step 3 not reached (skipped)');
  });

  it('turns a refusal before the browser into a tool failure and frees the slot', async () => {
    let attempts = 0;
    const handlers = createToolHandlers(
      toolsWith({
        inspectPage: () => {
          attempts += 1;
          return attempts === 1
            ? Promise.reject(new Error('The recording has 2 steps.'))
            : Promise.resolve(REACHED);
        },
      }),
      unusedEditor,
    );

    const error: unknown = await handlers
      .run(ARGS, SIGNAL, CALLER)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ToolFailure);
    expect((error as ToolFailure).message).toBe('The recording has 2 steps.');
    expect((error as ToolFailure).summary).toBe('login: could not start');
    await expect(handlers.run(ARGS, SIGNAL, CALLER)).resolves.toMatchObject({
      summary: 'login: step 3 reached',
    });
  });

  it('shares the one-run-at-a-time slot with replays', async () => {
    let finish: (inspection: PageInspection) => void = () => undefined;
    const started = vi.fn();
    const handlers = createToolHandlers(
      toolsWith({
        inspectPage: () => {
          started();
          return new Promise((resolve) => {
            finish = resolve;
          });
        },
        replay: () => Promise.reject(new Error('never reached')),
      }),
      unusedEditor,
    );
    const first = handlers.run(ARGS, SIGNAL, CALLER);
    await vi.waitFor(() => {
      expect(started).toHaveBeenCalledOnce();
    });

    for (const args of [
      ARGS,
      {
        tool: 'replay_recording',
        recording: 'login',
        isHeadless: true,
        timing: 'recorded',
        inputs: {},
      } as const,
    ]) {
      const error: unknown = await handlers
        .run(args, SIGNAL, CALLER)
        .catch((caught: unknown) => caught);
      expect((error as ToolFailure).message).toMatch(
        /already running in this server process/u,
      );
    }
    finish(REACHED);
    await first;
  });

  it('refuses an unknown recording before any run starts', async () => {
    const inspectPage = vi.fn();
    const handlers = createToolHandlers(
      toolsWith({ inspectPage }),
      unusedEditor,
    );

    await expect(
      handlers.run({ ...ARGS, recording: 'nope' }, SIGNAL, CALLER),
    ).rejects.toBeInstanceOf(ToolFailure);
    expect(inspectPage).not.toHaveBeenCalled();
  });
});
