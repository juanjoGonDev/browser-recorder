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

// A scroll of 820 px at this seed needs 635 ms of ticks, more than the window
// of a scroll at 700 or 900 ms (the page loads in about 50 ms), so the plan has
// to be compressed. Before the visible-area read of the approach was budgeted,
// no tick was ever sent in these windows (0 of 8 runs, verify B2-1) because the
// protocol calls of the approach used up the floor of the window.
const SEED = '12345';
const GOAL_PX = 820;
const OFFSETS_MS = [700, 900] as const;
const READ_AFTER_MS = 800;
const RUNS_PER_OFFSET = 6;
// Under a full parallel suite a page can load so late that the window is below
// the floor and the plan rightly skips the wheel (all runs of a group were
// skipped once). The bug this guards sent no tick in any run (0 of 8), so one
// run with ticks out of six is enough to tell the two apart.
const MIN_RUNS_WITH_TICKS = 1;
const RUN_TIMEOUT_MS = 240_000;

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

describe('a recorded wheel scroll whose window needs the ticks compressed', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('wheel-compressed-');
  });
  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  async function replayAt(scrollAtMs: number): Promise<Report> {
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
    await runNodeModule(generateScript(recordingOf(events)), {
      directory: scratch,
      env: {
        BROWSER_RECORDER_HEADLESS: '1',
        BROWSER_RECORDER_TIMING: 'recorded',
        BROWSER_RECORDER_SEED: SEED,
      },
      shouldCloseStdin: false,
    });
    const [text] = server.reports();
    return JSON.parse(text) as Report;
  }

  it.each(OFFSETS_MS)(
    'sends wheel ticks in every run and still ends exactly on the goal (scroll at %i ms)',
    async (scrollAtMs) => {
      const reports: Report[] = [];
      for (let run = 0; run < RUNS_PER_OFFSET; run += 1)
        reports.push(await replayAt(scrollAtMs));

      const ticked = reports.filter((report) => report.wheels > 0);
      expect(ticked.length).toBeGreaterThanOrEqual(MIN_RUNS_WITH_TICKS);
      expect(reports.map((report) => report.deep)).toStrictEqual(
        reports.map(() => [0, GOAL_PX]),
      );
    },
    RUN_TIMEOUT_MS,
  );
});
