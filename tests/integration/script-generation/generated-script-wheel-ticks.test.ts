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

// A recorded scroll whose window is long enough to fit wheel ticks (77 of 80
// runs tick, where a window of 200 ms never does). Chromium applies a tick after
// its call returned, so without the settle and the read-back a tick can land
// after the exact scrollTo and leave the list one notch past the position: 20 of
// 33 ticking runs before the fix.
const SCROLL_AFTER_MS = 600;
const GOAL_PX = 217;
const READ_AFTER_MS = 700;
// The window opens at a key press that comes after the page has loaded on any
// runner. Opened at the start, a slow first navigation ate it: no run wheeled
// on Windows CI, nor locally with every page arriving 200 ms late.
const PAGE_DELAY_MS = 200;
const PRESS_AT_MS = 1000;
const SCROLL_AT_MS = PRESS_AT_MS + SCROLL_AFTER_MS;
// Without the settle and the read-back, 45% of the replays (36 of 80) end off
// the goal, so ten replays miss that bug with probability 0.55^10, about 0.25%
// (five would miss it 5% of the time).
const RUNS = 10;
const RUN_TIMEOUT_MS = 180_000;

const DEEP: Target = {
  locator: { kind: 'css', selector: '#deep' },
  nth: null,
  framePath: [],
  description: 'deep box',
};

const events: readonly RecordingEvent[] = [
  {
    kind: 'page-opened',
    offsetMs: 0,
    pageId: 'page1',
    openerPageId: null,
    cause: 'user',
    url: 'about:blank',
  },
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: '' },
  {
    kind: 'press',
    offsetMs: PRESS_AT_MS,
    pageId: 'page1',
    target: null,
    key: 'Shift',
  },
  {
    kind: 'scroll',
    offsetMs: SCROLL_AT_MS,
    pageId: 'page1',
    target: DEEP,
    x: 0,
    y: GOAL_PX,
  },
  {
    kind: 'click',
    offsetMs: SCROLL_AT_MS + READ_AFTER_MS,
    pageId: 'page1',
    target: {
      locator: { kind: 'css', selector: '#report' },
      nth: null,
      framePath: [],
      description: 'report',
    },
    button: 'left',
    modifiers: [],
  },
];

interface Report {
  readonly deep: readonly number[];
  readonly wheels: number;
}

describe('a recorded wheel scroll against a list in a shadow root', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer({ pageDelayMs: PAGE_DELAY_MS });
    scratch = createScratchDir('wheel-ticks-');
  });
  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  async function replayOnce(): Promise<Report> {
    server.clearReports();
    const url = server.urlFor('scroll-shadow.html');
    const script = generateScript(
      recordingOf(
        events.map((event) =>
          event.kind === 'goto' ? { ...event, url } : event,
        ),
      ),
    );
    await runNodeModule(script, {
      directory: scratch,
      env: { BROWSER_RECORDER_HEADLESS: '1' },
      shouldCloseStdin: false,
    });
    const [text] = server.reports();
    return JSON.parse(text) as Report;
  }

  it(
    'ends exactly on the goal in every run, and the runs really wheeled',
    async () => {
      const reports: Report[] = [];
      for (let run = 0; run < RUNS; run += 1) reports.push(await replayOnce());

      expect(reports.map((report) => report.deep)).toStrictEqual(
        reports.map(() => [0, GOAL_PX]),
      );
      expect(
        reports.filter((report) => report.wheels > 0).length,
      ).toBeGreaterThan(0);
    },
    RUN_TIMEOUT_MS,
  );
});
