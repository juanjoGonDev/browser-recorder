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
const MAX_MISSED_TICK_RUNS = 1;
// Host scheduling may cost one tick even after the page is loaded; five of six
// runs still reject the regression that sent no wheel tick in any run.
const MIN_RUNS_WITH_TICKS = RUNS_PER_WINDOW - MAX_MISSED_TICK_RUNS;
// The window opens at a key press that comes after the page has loaded on any
// runner. Opened at the start, a slow first navigation ate the 700 ms window:
// no run ticked on Windows CI, nor locally with every page arriving 200 ms late.
const PAGE_DELAY_MS = 200;
const PRESS_AT_MS = 1000;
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

function startedOnTime(stdout: string): boolean {
  const marker = new RegExp(`^::step ${String(PRESS_STEP)} (\\d+)$`, 'mu');
  const startedAt = Number(marker.exec(stdout)?.[1] ?? Infinity);
  return startedAt <= PRESS_AT_MS + PRESS_LATE_TOLERANCE_MS;
}

describe('a recorded wheel scroll whose window needs the ticks compressed', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer({ pageDelayMs: PAGE_DELAY_MS });
    scratch = createScratchDir('wheel-compressed-');
  });
  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  async function replayWithin(windowMs: number): Promise<Replay> {
    const scrollAtMs = PRESS_AT_MS + windowMs;
    server.clearReports();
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
        url: server.urlFor('scroll-shadow.html'),
      },
      {
        kind: 'press',
        offsetMs: PRESS_AT_MS,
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
      isOnTime: startedOnTime(run.stdout),
    };
  }

  it.each(WINDOWS_MS)(
    'sends wheel ticks in at least five of six runs and still ends exactly on the goal (window of %i ms)',
    async (windowMs) => {
      const replays: Replay[] = [];
      for (let run = 0; run < RUNS_PER_WINDOW; run += 1)
        replays.push(await replayWithin(windowMs));
      const onTimeReplays = replays.filter((replay) => replay.isOnTime);
      const reports = replays.map((replay) => replay.report);

      expect(onTimeReplays.length).toBeGreaterThanOrEqual(MIN_ON_TIME_RUNS);
      const tickedRuns = reports.filter((report) => report.wheels > 0);
      expect(tickedRuns.length).toBeGreaterThanOrEqual(MIN_RUNS_WITH_TICKS);
      expect(reports.map((report) => report.deep)).toStrictEqual(
        reports.map(() => [0, GOAL_PX]),
      );
    },
    RUN_TIMEOUT_MS,
  );
});
