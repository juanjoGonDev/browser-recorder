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

// Every wheel tick makes this page start a 150 ms task a moment later, so the
// calls the wheel lead ends with (the settle reads, the probe release, the
// detach) meet a long task, which is what a heavy page does to them. Before the
// lead was bounded by its deadline, 22 of 30 scroll markers were more than
// 100 ms late here (43 of 80 replays in the verification, on a page with a
// task every 200 ms). A replay scrolls five times, down and up, so two replays
// are ten chances: the bug is missed with probability about 0.3^10, far below
// 0.01%.
const REPLAYS = 2;
const TOLERANCE_MS = 100;
const FIRST_SCROLL_MS = 1000;
const SCROLL_GAP_MS = 900;
const GOAL_PX = 217;
const SCROLL_GOALS = [GOAL_PX, 0, GOAL_PX, 0, GOAL_PX] as const;
// Steps 0 and 1 are the page opening and the goto.
const FIRST_SCROLL_STEP = 2;
const BUSY_PAGE = 'scroll-shadow.html?busyOnWheelMs=150';
const RUN_TIMEOUT_MS = 120_000;

// Offsets count from the start of the script, so a goto that outlasts the first
// scroll offset starts the scroll late and eats its window. The schedule is
// placed after the load this runner just measured for the same page.
const offsetOf = (index: number, loadMs: number): number =>
  loadMs + FIRST_SCROLL_MS + index * SCROLL_GAP_MS;

const css = (selector: string): Target => ({
  locator: { kind: 'css', selector },
  nth: null,
  framePath: [],
  description: selector,
});

describe('recorded wheel scrolls on a page with long main-thread tasks', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('busy-wheel-');
  });
  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  const opening = (): RecordingEvent[] => [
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
  ];

  async function run(source: string): Promise<string> {
    const result = await runNodeModule(source, {
      directory: scratch,
      env: {
        BROWSER_RECORDER_HEADLESS: '1',
        BROWSER_RECORDER_TIMING: 'recorded',
      },
      shouldCloseStdin: false,
    });
    return result.stdout;
  }

  async function measureLoadMs(): Promise<number> {
    const stdout = await run(generateScript(recordingOf(opening())));
    return Number(/^::done (\d+)$/mu.exec(stdout)?.[1] ?? Number.NaN);
  }

  function script(loadMs: number): string {
    const events: RecordingEvent[] = [
      ...opening(),
      ...SCROLL_GOALS.map((y, index): RecordingEvent => ({
        kind: 'scroll',
        offsetMs: offsetOf(index, loadMs),
        pageId: 'page1',
        target: css('#deep'),
        x: 0,
        y,
      })),
      {
        kind: 'click',
        offsetMs: offsetOf(SCROLL_GOALS.length, loadMs),
        pageId: 'page1',
        target: css('#report'),
        button: 'left',
        modifiers: [],
      },
    ];
    return generateScript(recordingOf(events));
  }

  async function lateMarkers(): Promise<number[]> {
    const loadMs = await measureLoadMs();
    const lines = (await run(script(loadMs))).split('\n');
    return SCROLL_GOALS.map((_goal, index) => {
      const prefix = `::step ${String(FIRST_SCROLL_STEP + index)} `;
      const marker = lines.find((line) => line.startsWith(prefix));
      return (
        Number(marker?.split(' ')[2] ?? Number.NaN) - offsetOf(index, loadMs)
      );
    });
  }

  it(
    'keeps every scroll marker within the tolerance',
    async () => {
      const late: number[] = [];
      for (let replay = 0; replay < REPLAYS; replay += 1)
        late.push(...(await lateMarkers()));

      expect(late).toHaveLength(REPLAYS * SCROLL_GOALS.length);
      expect(late.filter((ms) => !(ms <= TOLERANCE_MS))).toStrictEqual([]);
    },
    RUN_TIMEOUT_MS,
  );
});
