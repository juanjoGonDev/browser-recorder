import { describe, expect, it } from 'vitest';

import type {
  RunFolder,
  RunLogService,
} from '../../../src/replay-run-log/application/run-log-service.ts';
import { createRunLogService } from '../../../src/replay-run-log/application/run-log-service.ts';
import type { RunLogInput } from '../../../src/replay-run-log/domain/run-log.ts';
import { createMemoryRunLogStore } from '../../support/memory-run-log-store.ts';

const START = new Date('2026-03-05T14:07:09.123Z');
const BASE_NAME = '2026-03-05T14-07-09-123Z';
/** Past the length where a RegExp built from the value overflows the stack. */
const HUGE_VALUE_LENGTH = 20_000;
const END_MS = START.getTime() + 2500;

function stamp(second: number): string {
  return `2026-03-05T14-07-${String(second).padStart(2, '0')}-123Z`;
}

function setup(nowMs = START.getTime()) {
  const store = createMemoryRunLogStore();
  const clock = { nowMs };
  const service = createRunLogService({
    store,
    now: () => new Date(clock.nowMs),
  });
  return { store, service, clock };
}

async function reserved(service: RunLogService): Promise<RunFolder> {
  const folder = await service.reserveRun('demo');
  if (folder === null) throw new Error('Expected a reserved folder');
  return folder;
}

const INPUT: Omit<RunLogInput, 'startedAt' | 'durationMs'> = {
  recording: {
    slug: 'demo',
    name: 'Demo',
    browser: {
      browserId: 'bundled',
      profileMode: 'ephemeral',
      sourceProfile: null,
    },
    events: [],
  },
  timing: 'recorded',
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
};

describe('src/replay-run-log/application/run-log-service.ts', () => {
  it('reserves a folder named after the UTC start, after making runs/', async () => {
    const { service, store } = setup();
    const folder = await service.reserveRun('demo');
    expect(folder).toMatchObject({
      slug: 'demo',
      name: BASE_NAME,
      path: `/library/demo/runs/${BASE_NAME}`,
    });
    expect(store.calls).toStrictEqual([
      'makeRunsDirectory:demo',
      `makeFolder:${BASE_NAME}`,
    ]);
  });

  it('takes the next suffix when the instant is already used', async () => {
    const { service, store } = setup();
    store.folders.set('demo', new Set([BASE_NAME, `${BASE_NAME}-2`]));
    const folder = await service.reserveRun('demo');
    expect(folder?.name).toBe(`${BASE_NAME}-3`);
  });

  it('gives up without a folder when all nine names are taken', async () => {
    const { service, store } = setup();
    store.folders.set(
      'demo',
      new Set([
        BASE_NAME,
        ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${BASE_NAME}-${String(n)}`),
      ]),
    );
    expect(await service.reserveRun('demo')).toBeNull();
  });

  it('gives no folder, and makes none, when runs/ cannot be made', async () => {
    const { service, store } = setup();
    store.failing.makeRunsDirectory = new Error('ENOENT');
    expect(await service.reserveRun('demo')).toBeNull();
    expect(store.calls).toStrictEqual(['makeRunsDirectory:demo']);
  });

  it('gives no folder when a folder cannot be made', async () => {
    const { service, store } = setup();
    store.failing.makeFolder = new Error('EACCES');
    expect(await service.reserveRun('demo')).toBeNull();
  });

  it('writes run.json with the start and the duration it measured', async () => {
    const { service, store, clock } = setup();
    const folder = await reserved(service);
    clock.nowMs = END_MS;
    const result = await service.recordRun(folder, INPUT);
    const written = JSON.parse(
      store.files.get(`demo/${BASE_NAME}`) ?? '{}',
    ) as Record<string, unknown>;
    expect(result.warning).toBeNull();
    expect(written).toMatchObject({
      version: 1,
      outcome: 'succeeded',
      startedAt: '2026-03-05T14:07:09.123Z',
      durationMs: 2500,
    });
  });

  it('turns a write failure into a warning and still prunes', async () => {
    const { service, store } = setup();
    const folder = await reserved(service);
    store.failing.writeRunJson = Object.assign(new Error('disk full'), {
      code: 'ENOSPC',
    });
    const result = await service.recordRun(folder, INPUT);
    expect(result.warning).toBe('The run log could not be saved (ENOSPC).');
    expect(store.calls).toContain('listFolders');
  });

  it('turns a log that cannot be built into a warning and still prunes', async () => {
    const { service, store } = setup();
    store.folders.set(
      'demo',
      new Set(Array.from({ length: 10 }, (_, index) => stamp(index))),
    );
    const folder = await reserved(service);
    const unbuildable = {
      ...INPUT,
      get warnings(): readonly string[] {
        throw new RangeError('cannot build');
      },
    };
    const result = await service.recordRun(folder, unbuildable);
    expect(result.warning).toBe('The run log could not be saved.');
    expect(store.folders.get('demo')?.size).toBe(10);
    expect(store.files.size).toBe(0);
  });

  it('writes the log of a typed value of 20,000 characters, blanked', async () => {
    const { service, store } = setup();
    const folder = await reserved(service);
    const value = `n${'x'.repeat(HUGE_VALUE_LENGTH)}`;
    const result = await service.recordRun(folder, {
      ...INPUT,
      errorMessage: `could not type ${value} here`,
      outcome: 'failed',
      recording: {
        ...INPUT.recording,
        events: [
          {
            offsetMs: 0,
            pageId: 'page1',
            kind: 'fill',
            target: {
              locator: { kind: 'label', text: 'Name' },
              nth: null,
              framePath: [],
              description: 'Name',
            },
            value,
            isSensitive: false,
          },
        ],
      },
    });
    expect(result.warning).toBeNull();
    const written = store.files.get(`demo/${folder.name}`) ?? '';
    expect(written).toContain('could not type [redacted] here');
    expect(written).not.toContain('xxxxxxxx');
  });

  it('writes the log of a typed value with a lone surrogate', async () => {
    const { service, store } = setup();
    store.folders.set(
      'demo',
      new Set(Array.from({ length: 10 }, (_, index) => stamp(index))),
    );
    const folder = await reserved(service);
    const result = await service.recordRun(folder, {
      ...INPUT,
      recording: {
        ...INPUT.recording,
        events: [
          {
            offsetMs: 0,
            pageId: 'page1',
            kind: 'fill',
            target: {
              locator: { kind: 'label', text: 'Name' },
              nth: null,
              framePath: [],
              description: 'Name',
            },
            value: 'abc\uD83D',
            isSensitive: false,
          },
        ],
      },
    });
    expect(result.warning).toBeNull();
    expect(store.files.has(`demo/${folder.name}`)).toBe(true);
    expect(store.folders.get('demo')?.size).toBe(10);
  });

  it('words a write failure without a code plainly', async () => {
    const { service, store } = setup();
    const folder = await reserved(service);
    store.failing.writeRunJson = new Error('boom');
    expect((await service.recordRun(folder, INPUT)).warning).toBe(
      'The run log could not be saved.',
    );
  });

  it('prunes to ten after the write, keeping the newest', async () => {
    const { service, store } = setup();
    store.folders.set(
      'demo',
      new Set(Array.from({ length: 10 }, (_, index) => stamp(index))),
    );
    const folder = await reserved(service);
    await service.recordRun(folder, INPUT);
    expect(store.folders.get('demo')?.size).toBe(10);
    expect(store.folders.get('demo')?.has(stamp(0))).toBe(false);
    expect(store.folders.get('demo')?.has(BASE_NAME)).toBe(true);
    const calls = store.calls;
    expect(calls.indexOf(`writeRunJson:${BASE_NAME}`)).toBeLessThan(
      calls.indexOf('listFolders'),
    );
  });

  it('prunes the oldest runs even when the store lists them newest first', async () => {
    const { service, store } = setup();
    const newestFirst = Array.from({ length: 10 }, (_, index) =>
      stamp(index),
    ).reverse();
    store.folders.set('demo', new Set(newestFirst));
    const folder = await reserved(service);
    await service.recordRun(folder, INPUT);
    expect(store.folders.get('demo')?.has(stamp(0))).toBe(false);
    expect(store.folders.get('demo')?.has(stamp(8))).toBe(true);
  });

  it('leaves foreign entries and other recordings alone', async () => {
    const { service, store } = setup();
    store.folders.set(
      'demo',
      new Set([
        'notes.txt',
        ...Array.from({ length: 10 }, (_, index) => stamp(index)),
      ]),
    );
    store.folders.set(
      'other',
      new Set(Array.from({ length: 12 }, (_, index) => stamp(index))),
    );
    const folder = await reserved(service);
    await service.recordRun(folder, INPUT);
    expect(store.folders.get('demo')?.has('notes.txt')).toBe(true);
    expect(store.folders.get('other')?.size).toBe(12);
  });

  it('keeps the result when pruning fails', async () => {
    const { service, store } = setup();
    store.folders.set(
      'demo',
      new Set(Array.from({ length: 11 }, (_, index) => stamp(index))),
    );
    const folder = await reserved(service);
    store.failing.removeFolder = new Error('EBUSY');
    const result = await service.recordRun(folder, INPUT);
    expect(result.warning).toBeNull();
    store.failing.listFolders = new Error('EIO');
    expect((await service.recordRun(folder, INPUT)).warning).toBeNull();
  });

  it('discards a reserved folder of a replay that never started', async () => {
    const { service, store } = setup();
    const folder = await reserved(service);
    await service.discardRun(folder);
    expect(store.folders.get('demo')?.has(BASE_NAME)).toBe(false);
    expect(store.calls.at(-1)).toBe(`removeFolder:${BASE_NAME}`);
  });

  it('does not throw when the folder cannot be discarded', async () => {
    const { service, store } = setup();
    const folder = await reserved(service);
    store.failing.removeFolder = new Error('EBUSY');
    await expect(service.discardRun(folder)).resolves.toBeUndefined();
  });

  describe('latestRun', () => {
    function runJson(outcome: string): string {
      return JSON.stringify({
        version: 1,
        recording: { slug: 'demo', name: 'Demo' },
        startedAt: '2026-03-05T14:07:09.123Z',
        durationMs: 10,
        outcome,
        error: null,
        block: null,
        steps: [],
        warnings: [],
      });
    }

    it('reads the newest run folder that holds a readable log', async () => {
      const { store, service } = setup();
      store.folders.set(
        'demo',
        new Set([stamp(1), stamp(3), stamp(2), 'notes']),
      );
      store.files.set(`demo/${stamp(1)}`, runJson('succeeded'));
      store.files.set(`demo/${stamp(2)}`, runJson('cancelled'));
      store.files.set(`demo/${stamp(3)}`, '{"version":1,');

      const latest = await service.latestRun('demo');

      expect(latest).toMatchObject({
        name: stamp(2),
        path: `/library/demo/runs/${stamp(2)}`,
        summary: { slug: 'demo', outcome: 'cancelled' },
      });
    });

    it('finds nothing for a recording that never ran or cannot be listed', async () => {
      const { store, service } = setup();
      await expect(service.latestRun('demo')).resolves.toBeNull();
      store.folders.set('demo', new Set([stamp(1)]));
      store.failing.listFolders = new Error('EACCES');
      await expect(service.latestRun('demo')).resolves.toBeNull();
    });
  });
});
