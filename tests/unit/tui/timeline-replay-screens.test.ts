import { describe, expect, it } from 'vitest';

import {
  RECORDED_TIMING,
  humanTiming,
} from '../../../src/shared/domain/replay-timing.ts';
import type {
  ReplayScreen,
  TimelineScreen,
} from '../../../src/tui/domain/app-state.ts';
import type { ReplayView } from '../../../src/tui/domain/app-views.ts';
import { renderReplayScreen } from '../../../src/tui/render/screens/replay-screen.ts';
import { renderTimelineScreen } from '../../../src/tui/render/screens/timeline-screen.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { createStyle } from '../../../src/tui/render/ansi.ts';
import { plainContext } from '../../support/render-context.ts';
import { clicks, recordingWith } from '../../support/tui-fixtures.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';

function timeline(count: number, selected = 0): TimelineScreen {
  return {
    kind: 'timeline',
    recording: recordingWith(clicks(count)),
    cursor: { selected, top: 0 },
  };
}

function replay(view: ReplayView, count = 5): ReplayScreen {
  return {
    kind: 'replay',
    browser: BRAVE_CHOICE,
    warnings: [],
    name: 'Checkout flow',
    events: clicks(count),
    view,
    timing: RECORDED_TIMING,
    startedAtMs: 0,
  };
}

const FOLDER = '/library/checkout/runs/2026-03-05T14-07-09-123Z';

const running: ReplayView = {
  status: 'running',
  errorMessage: null,
  warnings: [],
  runDirectory: null,
  steps: [
    { index: 0, status: 'done', driftMs: 4 },
    { index: 1, status: 'done', driftMs: -3 },
    { index: 2, status: 'running', driftMs: null },
    { index: 3, status: 'pending', driftMs: null },
    { index: 4, status: 'pending', driftMs: null },
  ],
};

describe('src/tui/render/screens/replay-screen.ts (browser)', () => {
  it('names the browser and profile the replay runs on', () => {
    const text = renderReplayScreen(replay(running), plainContext()).body.join(
      '\n',
    );
    expect(text).toContain('Brave · managed');
  });

  it('shows the fallback warning with the missing browser name', () => {
    const text = renderReplayScreen(
      {
        ...replay(running),
        browser: { ...BRAVE_CHOICE, browserId: 'bundled' },
        warnings: ['Brave is not installed: replaying on bundled Chromium'],
      },
      plainContext(),
    ).body.join('\n');
    expect(text).toContain(
      '! Brave is not installed: replaying on bundled Chromium',
    );
    expect(text).toContain('Chromium (bundled) · managed');
  });

  it('lists the warnings of the run after the launch warnings', () => {
    const text = renderReplayScreen(
      {
        ...replay({
          ...running,
          status: 'succeeded',
          warnings: ['Stopped waiting for the network\u001b[31m'],
        }),
        warnings: ['launch note'],
      },
      plainContext(),
    ).body.join('\n');
    expect(text).toContain('! launch note');
    expect(text).toContain('! Stopped waiting for the network·[31m');
    expect(text.indexOf('! launch note')).toBeLessThan(
      text.indexOf('! Stopped waiting'),
    );
  });

  it('lists the warning of a skipped hover while the replay succeeds', () => {
    const text = renderReplayScreen(
      replay({
        ...running,
        status: 'succeeded',
        warnings: [
          'Skipped the hover of step 4: locator.hover: Timeout 2000ms exceeded.',
        ],
      }),
      plainContext(),
    ).body.join('\n');
    expect(text).toContain(
      '! Skipped the hover of step 4: locator.hover: Timeout 2000ms exceeded.',
    );
  });

  it('keeps the running step visible below the run warnings too', () => {
    const text = renderReplayScreen(
      replay({ ...running, warnings: ['one', 'two'] }, 40),
      plainContext({ height: 8 }),
    ).body.join('\n');
    expect(text).toContain('! two');
    expect(text).toContain('Step 2');
  });

  it('keeps the running step visible below the warnings', () => {
    const text = renderReplayScreen(
      { ...replay(running, 40), warnings: ['one', 'two'] },
      plainContext({ height: 8 }),
    ).body.join('\n');
    expect(text).toContain('! two');
    expect(text).toContain('Step 2');
  });
});

describe('src/tui/render/screens/timeline-screen.ts', () => {
  it('shows the recorded browser and profile', () => {
    const view = renderTimelineScreen(timeline(3), plainContext());
    expect(view.body.join('\n')).toContain('Chromium (bundled) · ephemeral');
  });

  it('summarises the recording and lists events with offsets', () => {
    const view = renderTimelineScreen(timeline(3), plainContext());
    const text = view.body.join('\n');
    expect(view.title).toBe('Timeline · Checkout flow');
    expect(text).toContain('3 events');
    expect(text).toContain('1:00');
    expect(text).toContain('+00:02.000');
    expect(text).toContain('Step 2');
  });

  it('marks the selected event and keeps it visible when scrolling', () => {
    const view = renderTimelineScreen(
      timeline(40, 30),
      plainContext({ height: 8 }),
    );
    const lines = view.body;
    expect(
      lines.find((line) => line.includes('Step 30'))?.startsWith('❯'),
    ).toBe(true);
    expect(lines.length).toBeLessThanOrEqual(8);
  });

  it('shows a message for a recording without events', () => {
    expect(
      renderTimelineScreen(timeline(0), plainContext()).body.join('\n'),
    ).toContain('No events were recorded.');
  });

  it('lists the scroll keys', () => {
    expect(
      renderTimelineScreen(timeline(2), plainContext()).hints.map(
        (hint) => hint.key,
      ),
    ).toEqual(['↑↓', 'pgup/pgdn', 'esc']);
  });
});

describe('src/tui/render/screens/replay-screen.ts', () => {
  it('highlights the running step and marks earlier steps done', () => {
    const lines = renderReplayScreen(replay(running), plainContext()).body;
    expect(lines.find((line) => line.includes('Step 0'))?.startsWith('✓')).toBe(
      true,
    );
    expect(lines.find((line) => line.includes('Step 1'))?.startsWith('✓')).toBe(
      true,
    );
    expect(lines.find((line) => line.includes('Step 2'))?.startsWith('▶')).toBe(
      true,
    );
    expect(lines.find((line) => line.includes('Step 3'))?.startsWith('·')).toBe(
      true,
    );
  });

  it('highlights the running step with reverse video when color is on', () => {
    const lines = renderReplayScreen(
      replay(running),
      plainContext({ style: createStyle(true) }),
    ).body;
    expect(
      lines.find((line) => line.includes('Step 2'))?.startsWith('\u001b[7m'),
    ).toBe(true);
    expect(
      lines.find((line) => line.includes('Step 1'))?.startsWith('\u001b[7m'),
    ).toBe(false);
  });

  it('shows the drift of every finished step', () => {
    const text = renderReplayScreen(replay(running), plainContext()).body.join(
      '\n',
    );
    expect(text).toContain('+4ms');
    expect(text).toContain('-3ms');
  });

  it('shows the status and progress while running', () => {
    const text = renderReplayScreen(
      replay(running),
      plainContext({ nowMs: 2500 }),
    ).body.join('\n');
    expect(text).toContain('Running');
    expect(text).toContain('step 3/5');
    expect(text).toContain('00:02.500');
  });

  it('reports a failure with its message and offers to go back', () => {
    const failed: ReplayView = {
      ...running,
      status: 'failed',
      errorMessage: 'locator not found',
      warnings: [],
      runDirectory: null,
    };
    const view = renderReplayScreen(replay(failed), plainContext());
    expect(view.body.join('\n')).toContain('Failed');
    expect(view.body.join('\n')).toContain('locator not found');
    expect(view.hints.map((hint) => hint.key)).toEqual(['esc']);
  });

  it('shows succeeded and cancelled runs', () => {
    const done: ReplayView = {
      status: 'succeeded',
      errorMessage: null,
      warnings: [],
      runDirectory: null,
      steps: running.steps.map((step) => ({
        ...step,
        status: 'done',
        driftMs: 1,
      })),
    };
    expect(
      renderReplayScreen(replay(done), plainContext()).body.join('\n'),
    ).toContain('Finished');
    const cancelled: ReplayView = { ...running, status: 'cancelled' };
    expect(
      renderReplayScreen(replay(cancelled), plainContext()).body.join('\n'),
    ).toContain('Cancelled');
  });

  it('offers to cancel while running', () => {
    expect(
      renderReplayScreen(replay(running), plainContext()).hints.map(
        (hint) => hint.key,
      ),
    ).toEqual(['c']);
  });

  it('follows the running step in a long list', () => {
    const steps = Array.from(
      { length: 60 },
      (_, index) =>
        ({
          index,
          status: index < 40 ? 'done' : index === 40 ? 'running' : 'pending',
          driftMs: index < 40 ? 2 : null,
        }) as const,
    );
    const long: ReplayScreen = {
      ...replay(
        {
          status: 'running',
          errorMessage: null,
          warnings: [],
          runDirectory: null,
          steps,
        },
        60,
      ),
    };
    const view = renderReplayScreen(long, plainContext({ height: 10 }));
    expect(view.body.join('\n')).toContain('Step 40');
    expect(view.body.length).toBeLessThanOrEqual(10);
  });

  it('colors a drift above the tolerance as a warning', () => {
    const slow: ReplayView = {
      ...running,
      steps: [
        { index: 0, status: 'done', driftMs: 250 },
        ...running.steps.slice(1),
      ],
    };
    const text = renderReplayScreen(
      replay(slow),
      plainContext({ style: createStyle(true) }),
    ).body.join('\n');
    expect(text).toContain('\u001b[33m+250ms');
  });
});

describe('src/tui/render/screens/replay-screen.ts (timing)', () => {
  it('shows the recorded mode label', () => {
    const text = renderReplayScreen(replay(running), plainContext()).body.join(
      '\n',
    );
    expect(text).toContain('recorded timing');
  });

  it('shows the human mode label with its range', () => {
    const screen = { ...replay(running), timing: humanTiming() };
    const text = renderReplayScreen(screen, plainContext()).body.join('\n');
    expect(text).toContain('human timing 250-900 ms');
    expect(text).not.toContain('recorded timing');
  });

  it('shows no drift column in human mode even if a view carries drift', () => {
    const recorded = renderReplayScreen(replay(running), plainContext());
    const human = renderReplayScreen(
      { ...replay(running), timing: humanTiming() },
      plainContext(),
    );
    expect(recorded.body.join('\n')).toContain('+4ms');
    expect(human.body.join('\n')).not.toMatch(/[+-]\d+ms/u);
  });
});

describe('src/tui/render/screens/replay-screen.ts (block message)', () => {
  const blocked = (message: string): ReplayView => ({
    ...running,
    status: 'failed',
    errorMessage: message,
    runDirectory: FOLDER,
  });

  it('shows an F5 block with its vendor, status and support ID', () => {
    const text = renderReplayScreen(
      replay(
        blocked(
          'Blocked by F5 at https://shop.test/login (HTTP 200, support ID 1234567890123)',
        ),
      ),
      plainContext({ width: 100 }),
    ).body.join('\n');
    expect(text).toContain('Failed');
    expect(text).toContain(
      '✖ Blocked by F5 at https://shop.test/login (HTTP 200, support ID 1234567890123)',
    );
    expect(text).toContain(`Run log: ${FOLDER}`);
  });

  it('shows a block of an unknown vendor without inventing one', () => {
    const text = renderReplayScreen(
      replay(
        blocked(
          'Blocked at https://shop.test/login (HTTP 429, vendor unknown)',
        ),
      ),
      plainContext({ width: 100 }),
    ).body.join('\n');
    expect(text).toContain('Blocked at https://shop.test/login');
    expect(text).toContain('HTTP 429, vendor unknown');
    expect(text).not.toContain('Blocked by');
  });

  it('shortens a long URL instead of cutting the support ID, within the height and width', () => {
    const message = `Blocked by F5 at https://shop.test/${'a'.repeat(50)} (HTTP 200, support ID 1234567890123)`;
    const body = renderReplayScreen(
      replay(blocked(message), 40),
      plainContext({ width: 60, height: 14 }),
    ).body;
    expect(body.join('\n')).toContain('Blocked by F5');
    expect(body.join('\n')).toContain('support ID 1234567890123)');
    expect(body.join('\n')).not.toContain('a'.repeat(50));
    expect(body.length).toBeLessThanOrEqual(14);
    for (const line of body) expect(cellWidth(line)).toBeLessThanOrEqual(60);
  });

  it('reserves exactly the rows the header takes for the step rows', () => {
    const height = 24;
    const context = plainContext({ width: 80, height });
    const stepRows = (view: ReplayView): number =>
      renderReplayScreen(replay(view, 40), context).body.filter((line) =>
        /^[✓▶·] \+/u.test(line),
      ).length;
    const twoRows = `boom ${'word '.repeat(20)}`;
    expect(stepRows(running)).toBe(height - 3);
    expect(stepRows(blocked('short'))).toBe(height - 4);
    expect(stepRows(blocked(twoRows))).toBe(height - 5);
  });

  it('strips control sequences from a block message', () => {
    const body = renderReplayScreen(
      replay(blocked('Blocked at https://shop.test/\u001b[2J (HTTP 403)')),
      plainContext({ width: 100 }),
    ).body;
    expect(body.join('')).not.toContain('\u001b');
    expect(body.join('\n')).toContain('HTTP 403');
  });
});

describe('src/tui/render/screens/replay-screen.ts (run folder)', () => {
  const outcomes = ['succeeded', 'failed', 'cancelled'] as const;

  it.each(outcomes)('shows the run folder when the replay %s', (status) => {
    const view: ReplayView = { ...running, status, runDirectory: FOLDER };
    const text = renderReplayScreen(
      replay(view),
      plainContext({ width: 100 }),
    ).body.join('\n');
    expect(text).toContain(`Run log: ${FOLDER}`);
  });

  it('shows nothing about a folder while the replay runs or when there is none', () => {
    const whileRunning = renderReplayScreen(
      replay({ ...running, runDirectory: FOLDER }),
      plainContext({ width: 100 }),
    ).body.join('\n');
    const without = renderReplayScreen(
      replay({ ...running, status: 'succeeded' }),
      plainContext({ width: 100 }),
    ).body.join('\n');
    expect(whileRunning).not.toContain('Run log');
    expect(without).not.toContain('Run log');
  });

  it('wraps a long folder path and strips control characters from it', () => {
    const long = `/library/${'a'.repeat(60)}/runs/${'b'.repeat(60)}\u001b[2J`;
    const view: ReplayView = {
      ...running,
      status: 'failed',
      runDirectory: long,
    };
    const body = renderReplayScreen(replay(view), plainContext()).body;
    expect(body.join('')).not.toContain('\u001b');
    expect(
      body.filter((line) => line.includes('b'.repeat(10))).length,
    ).toBeGreaterThan(0);
    expect(body.join('\n')).toContain('Run log:');
  });

  it('keeps the screen within its height with the folder lines present', () => {
    const view: ReplayView = {
      ...running,
      status: 'succeeded',
      runDirectory: FOLDER,
      steps: running.steps.map((step) => ({ ...step, status: 'done' })),
    };
    const context = plainContext({ height: 12 });
    expect(
      renderReplayScreen(replay(view, 40), context).body.length,
    ).toBeLessThanOrEqual(12);
  });
});
