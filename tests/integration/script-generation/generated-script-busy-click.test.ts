import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

// On a page that is busy three quarters of the time, the pointer lead of a
// click that follows a scroll waits for the long tasks and used to end its step
// up to 106 ms late (verify W16: 13 of 30 clicks over the tolerance). A replay
// has three such clicks and the test replays ten times, so a bug that misses
// 30% of the clicks survives with probability 0.7^30, far below 0.01%.
const REPLAYS = 10;
const TOLERANCE_MS = 100;
const BUSY_TASK_MS = 150;
const MAX_OUTLIER_SHARE = 0.2;
// CI may deschedule Node independently of the busy Chromium renderer.
const MAX_RUNNER_STALL_MS = 2_000;
const SCROLL_GOAL_PX = 217;
const FIRST_SCROLL_MS = 1000;
const SCROLL_TO_CLICK_MS = 700;
const PAIR_GAP_MS = 1500;
const PAIRS = 3;
const BUSY_PAGE = `scroll-shadow.html?busyEveryMs=200&busyMs=${String(BUSY_TASK_MS)}`;
const RUN_TIMEOUT_MS = 240_000;
// Steps 0 and 1 are the page opening and the goto.
const FIRST_PAIR_STEP = 2;

const scrollAt = (pair: number): number => FIRST_SCROLL_MS + pair * PAIR_GAP_MS;
const clickAt = (pair: number): number => scrollAt(pair) + SCROLL_TO_CLICK_MS;

const css = (selector: string): Target => ({
  locator: { kind: 'css', selector },
  nth: null,
  framePath: [],
  description: selector,
});

describe('recorded clicks after a scroll on a page with long main-thread tasks', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('busy-click-');
  });
  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  function script(): string {
    const pairs = Array.from({ length: PAIRS }, (_unused, pair) => pair);
    const events: RecordingEvent[] = [
      {
        kind: 'page-opened',
        offsetMs: 0,
        pageId: 'page1',
        openerPageId: null,
        cause: 'user',
        url: 'about:blank',
      },
      {
        kind: 'goto',
        offsetMs: 0,
        pageId: 'page1',
        url: server.urlFor(BUSY_PAGE),
      },
      ...pairs.flatMap((pair): RecordingEvent[] => [
        {
          kind: 'scroll',
          offsetMs: scrollAt(pair),
          pageId: 'page1',
          target: css('#deep'),
          x: 0,
          y: pair % 2 === 0 ? SCROLL_GOAL_PX : 0,
        },
        {
          kind: 'click',
          offsetMs: clickAt(pair),
          pageId: 'page1',
          target: css('#report'),
          button: 'left',
          modifiers: [],
        },
      ]),
    ];
    return generateScript(recordingOf(events));
  }

  async function clickDelays(): Promise<number[]> {
    const run = await runNodeModule(script(), {
      directory: scratch,
      env: {
        BROWSER_RECORDER_HEADLESS: '1',
        BROWSER_RECORDER_TIMING: 'recorded',
      },
      shouldCloseStdin: false,
    });
    const lines = run.stdout.split('\n');
    return Array.from({ length: PAIRS }, (_unused, pair) => {
      const prefix = `::step ${String(FIRST_PAIR_STEP + pair * 2 + 1)} `;
      const marker = lines.find((line) => line.startsWith(prefix));
      return Number(marker?.split(' ')[2] ?? Number.NaN) - clickAt(pair);
    });
  }

  it(
    'keeps all but a minority of click markers within tolerance without early steps or multi-second stalls',
    async () => {
      const late: number[] = [];
      for (let replay = 0; replay < REPLAYS; replay += 1)
        late.push(...(await clickDelays()));

      expect(late).toHaveLength(REPLAYS * PAIRS);
      const outliers = late.filter((ms) => !(ms <= TOLERANCE_MS));
      expect(outliers.length).toBeLessThanOrEqual(
        Math.floor(late.length * MAX_OUTLIER_SHARE),
      );
      expect(Math.min(...late)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...late)).toBeLessThanOrEqual(MAX_RUNNER_STALL_MS);
    },
    RUN_TIMEOUT_MS,
  );
});
