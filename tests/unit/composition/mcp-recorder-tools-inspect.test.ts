import { describe, expect, it } from 'vitest';

import type { InspectLaunch } from '../../../src/composition/inspect-launch.ts';
import type { LaunchedReplay } from '../../../src/composition/launch-replay.ts';
import { createMcpRecorderTools } from '../../../src/composition/mcp-recorder-tools.ts';
import type { LiveReplay } from '../../../src/replay/application/replay-runner.ts';
import {
  applyExit,
  applyMessage,
  createReplayProgress,
} from '../../../src/replay/domain/replay-progress.ts';
import { parseProgressLine } from '../../../src/replay/domain/parse-progress-line.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { clickAt } from '../../support/tui-fixtures.ts';

const RECORDING: Recording = {
  ...recordingOf(
    [
      { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://x.test/' },
      clickAt(100, 'Open'),
      clickAt(200, 'Send'),
    ],
    { slug: 'checkout' },
  ),
  inputs: [{ name: 'people', type: 'number', isRequired: true }],
};
const PAGE = JSON.stringify({
  url: 'https://x.test/cart?token=abc',
  isScoped: false,
  snapshot: '- button "Send"',
  candidates: [],
  groups: [],
});

function launchedWith(lines: readonly string[]): LaunchedReplay {
  const progress = applyExit(
    lines.reduce(
      (current, line) => applyMessage(current, parseProgressLine(line)),
      createReplayProgress([0, 100, 200]),
    ),
    0,
    false,
  );
  const live: LiveReplay = {
    isSpawned: true,
    snapshot: () => progress,
    subscribe: () => () => undefined,
    cancel: () => Promise.resolve(),
    resume: () => false,
    answerDialog: () => undefined,
    finished: Promise.resolve(progress),
  };
  return {
    recording: RECORDING,
    live,
    warnings: [],
    released: Promise.resolve(),
    runDirectory: null,
  };
}

function rig(launched: () => Promise<LaunchedReplay>) {
  const runs: InspectLaunch[] = [];
  const tools = createMcpRecorderTools({
    library: {
      list: () => Promise.resolve([]),
      load: () => Promise.resolve(RECORDING),
      clone: (slug, name) => Promise.resolve({ ...RECORDING, slug, name }),
    },
    launch: () => Promise.reject(new Error('a replay must not start')),
    inspect: (run) => {
      runs.push(run);
      return launched();
    },
    runLog: undefined,
    isHeadlessForced: false,
    now: () => new Date('2026-12-11T10:00:00.000Z'),
    today: () => '2026-12-11',
  });
  return { tools, runs };
}

const REQUEST = {
  stopBefore: 2,
  timing: 'recorded',
  inputs: { people: 2 },
  scope: null,
  signal: new AbortController().signal,
} as const;

describe('src/composition/mcp-recorder-tools.ts inspectPage', () => {
  it('runs a script that stops before the step, headless, and shows the page', async () => {
    const { tools, runs } = rig(() =>
      Promise.resolve(launchedWith(['::step 2 300', `::inspect ${PAGE}`])),
    );

    const inspection = await tools.inspectPage('checkout', REQUEST);

    expect(inspection).toMatchObject({
      isReached: true,
      step: 2,
      url: 'https://x.test/cart',
    });
    expect(runs[0]?.options.isHeadless).toBe(true);
    expect(runs[0]?.script).toContain('await inspectPage(close, page1, null);');
    expect(runs[0]?.options.inputs).toStrictEqual({
      values: { people: 2 },
      today: '2026-12-11',
    });
  });

  it('renders the scope into the script as a locator, never as code', async () => {
    const { tools, runs } = rig(() =>
      Promise.resolve(launchedWith([`::inspect ${PAGE}`])),
    );

    await tools.inspectPage('checkout', {
      ...REQUEST,
      scope: { kind: 'css', selector: '.calendar"); evil(); ("' },
    });

    expect(runs[0]?.script).toContain(
      'page1.locator(".calendar\\"); evil(); (\\"")',
    );
  });

  it('refuses a step the recording does not have before any browser starts', async () => {
    const { tools, runs } = rig(() => Promise.reject(new Error('unreachable')));

    await expect(
      tools.inspectPage('checkout', { ...REQUEST, stopBefore: 3 }),
    ).rejects.toThrow('has 3 steps, counted from 0: step 3 does not exist');
    expect(runs).toStrictEqual([]);
  });

  it('refuses invalid inputs before any browser starts', async () => {
    const { tools, runs } = rig(() => Promise.reject(new Error('unreachable')));

    await expect(
      tools.inspectPage('checkout', { ...REQUEST, inputs: {} }),
    ).rejects.toThrow();
    expect(runs).toStrictEqual([]);
  });

  it('does not start when the call was cancelled already', async () => {
    const { tools, runs } = rig(() => Promise.reject(new Error('unreachable')));
    const controller = new AbortController();
    controller.abort();

    await expect(
      tools.inspectPage('checkout', { ...REQUEST, signal: controller.signal }),
    ).rejects.toThrow('cancelled before');
    expect(runs).toStrictEqual([]);
  });

  it('passes on why the browser could not start', async () => {
    const { tools } = rig(() =>
      Promise.reject(new Error('Chromium (bundled) is not installed.')),
    );

    await expect(tools.inspectPage('checkout', REQUEST)).rejects.toThrow(
      'Chromium (bundled) is not installed.',
    );
  });

  it('reports a step the run never reached when no page was read', async () => {
    const { tools } = rig(() =>
      Promise.resolve(launchedWith(['::step 0 1', '::skip 2 2'])),
    );

    await expect(tools.inspectPage('checkout', REQUEST)).resolves.toMatchObject(
      { isReached: false, reason: 'skipped', step: 2 },
    );
  });
});
