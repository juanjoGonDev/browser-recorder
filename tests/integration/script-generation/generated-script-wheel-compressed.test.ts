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

// A scroll of 820 px at this seed needs 635 ms of ticks, more than a window of
// 700 or 900 ms holds, so the plan has to be compressed. Before the visible-area
// read of the approach was budgeted, no tick was ever sent in these windows (0
// of 8 runs, verify B2-1) because the protocol calls of the approach used up
// the floor of the window.
const SEED = '12345';
const GOAL_PX = 820;
const WINDOWS_MS = [700, 900] as const;
const READ_AFTER_MS = 800;
const RUNS_PER_WINDOW = 6;
// The window opens at a key press that comes after the page has loaded on any
// runner. Offsets count from the start of the script, so a navigation that
// outlasts the press offset starts the press late and eats the window. The press
// is therefore placed after the load this runner measured for the same page.
const PAGE_DELAY_MS = 200;
const PRESS_AFTER_LOAD_MS = 1000;
const RUN_TIMEOUT_MS = 240_000;
const PRESS_STEP = 2;
// A press that starts later than this ate part of the window before it opened.
const PRESS_LATE_TOLERANCE_MS = 150;
const MIN_ON_TIME_RUNS = 3;

const DEEP: Target = {
  locator: { kind: 'css', selector: '#deep' },
  nth: null,
  framePath: [],
  description: 'deep box',
};
const REPORT: Target = {
  locator: { kind: 'css', selector: '#report' },
  nth: null,
  framePath: [],
  description: 'report',
};

interface Report {
  readonly deep: readonly number[];
  readonly wheels: number;
}

interface Replay {
  readonly report: Report;
  readonly isOnTime: boolean;
}

const PAGE_OPENED: RecordingEvent = {
  kind: 'page-opened',
  offsetMs: 0,
  pageId: 'page1',
  openerPageId: null,
  cause: 'user',
  url: 'about:blank',
};

function startedOnTime(stdout: string, pressAtMs: number): boolean {
  const marker = new RegExp(`^::step ${String(PRESS_STEP)} (\\d+)$`, 'mu');
  const startedAt = Number(marker.exec(stdout)?.[1] ?? Infinity);
  return startedAt <= pressAtMs + PRESS_LATE_TOLERANCE_MS;
}

describe('a recorded wheel scroll whose window needs the ticks compressed', () => {
  let server: FixtureServer;
  let scratch: string;
  let pressAtMs: number;

  async function measureLoadMs(): Promise<number> {
    const events: RecordingEvent[] = [
      PAGE_OPENED,
      { kind: 'goto', offsetMs: 0, pageId: 'page1', url: loadUrl() },
    ];
    const run = await runNodeModule(generateScript(recordingOf(events)), {
      directory: scratch,
      env: {
        BROWSER_RECORDER_HEADLESS: '1',
        BROWSER_RECORDER_TIMING: 'recorded',
      },
      shouldCloseStdin: false,
    });
    return Number(/^::done (\d+)$/mu.exec(run.stdout)?.[1] ?? Infinity);
  }

  const loadUrl = (): string => server.urlFor('scroll-shadow.html');

  beforeAll(async () => {
    server = await startFixtureServer({ pageDelayMs: PAGE_DELAY_MS });
    scratch = createScratchDir('wheel-compressed-');
    pressAtMs = PRESS_AFTER_LOAD_MS + (await measureLoadMs());
  });
  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  async function replayWithin(windowMs: number): Promise<Replay> {
    const scrollAtMs = pressAtMs + windowMs;
    server.clearReports();
    const events: RecordingEvent[] = [
      PAGE_OPENED,
      { kind: 'goto', offsetMs: 0, pageId: 'page1', url: loadUrl() },
      {
        kind: 'press',
        offsetMs: pressAtMs,
        pageId: 'page1',
        target: null,
        key: 'Shift',
      },
      {
        kind: 'scroll',
        offsetMs: scrollAtMs,
        pageId: 'page1',
        target: DEEP,
        x: 0,
        y: GOAL_PX,
      },
      {
        kind: 'click',
        offsetMs: scrollAtMs + READ_AFTER_MS,
        pageId: 'page1',
        target: REPORT,
        button: 'left',
        modifiers: [],
      },
    ];
    const run = await runNodeModule(generateScript(recordingOf(events)), {
      directory: scratch,
      env: {
        BROWSER_RECORDER_HEADLESS: '1',
        BROWSER_RECORDER_TIMING: 'recorded',
        BROWSER_RECORDER_SEED: SEED,
      },
      shouldCloseStdin: false,
    });
    const [text] = server.reports();
    return {
      report: JSON.parse(text) as Report,
      isOnTime: startedOnTime(run.stdout, pressAtMs),
    };
  }

  it.each(WINDOWS_MS)(
    'sends wheel ticks in every on-time run and still ends exactly on the goal (window of %i ms)',
    async (windowMs) => {
      const replays: Replay[] = [];
      for (let run = 0; run < RUNS_PER_WINDOW; run += 1)
        replays.push(await replayWithin(windowMs));
      const reports = replays
        .filter((replay) => replay.isOnTime)
        .map((replay) => replay.report);

      expect(reports.length).toBeGreaterThanOrEqual(MIN_ON_TIME_RUNS);
      expect(reports.map((report) => report.wheels > 0)).toStrictEqual(
        reports.map(() => true),
      );
      expect(reports.map((report) => report.deep)).toStrictEqual(
        reports.map(() => [0, GOAL_PX]),
      );
    },
    RUN_TIMEOUT_MS,
  );
});
