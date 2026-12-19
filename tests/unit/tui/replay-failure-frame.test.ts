import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState, Screen } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import { clicks } from '../../support/tui-fixtures.ts';

const SIZE = { columns: 80, rows: 24 };
const STEP_COUNT = 40;
const MAX_FAILURE_ROWS = 3;
const SUPPORT_ID = '12345678901234567890';
const FOLDER = '/library/checkout/runs/2026-03-05T14-07-09-123Z';

function failedFrame(errorMessage: string): string[] {
  const screen: Screen = {
    kind: 'replay',
    browser: BRAVE_CHOICE,
    warnings: [],
    name: 'Checkout flow',
    events: clicks(STEP_COUNT),
    startedAtMs: 0,
    timing: RECORDED_TIMING,
    view: {
      status: 'failed',
      errorMessage,
      warnings: [],
      runDirectory: FOLDER,
      steps: [{ index: 0, status: 'running', driftMs: null }],
    },
  };
  const state: AppState = { ...initialState(), screen, nowMs: 900 };
  return renderApp(state, SIZE, false);
}

/** The failure starts at its marker, below the status row, and ends where the step rows begin. */
function failureRows(frame: readonly string[]): string[] {
  const first = frame.findIndex(
    (line, index) => index > 1 && line.includes('✖ '),
  );
  const isStep = (line: string): boolean => /^│ [✓▶·] \+/u.test(line);
  const end = frame.findIndex((line, index) => index > first && isStep(line));
  return first < 0 ? [] : frame.slice(first, end < 0 ? undefined : end);
}

const callLog = Array.from(
  { length: 12 },
  (_, index) => `  - waiting for locator #${String(index)} to be visible`,
);

describe('src/tui/render/render-app.ts (replay failure rows)', () => {
  it('keeps a Patchright error with a 12-line call log within the failure cap', () => {
    const message = [
      'page.click: Timeout 30000ms exceeded.',
      'Call log:',
      ...callLog,
    ].join('\n');
    const frame = failedFrame(message);
    expect(frame).toHaveLength(SIZE.rows);
    expect(failureRows(frame).length).toBeLessThanOrEqual(MAX_FAILURE_ROWS);
    expect(frame.join('\n')).toContain('page.click: Timeout 30000ms exceeded.');
    expect(frame.join('\n')).not.toContain('waiting for locator');
  });

  it('still shows the vendor and support ID of a block on a 2 KB URL', () => {
    const url = `https://shop.test/${'a'.repeat(2048)}`;
    const frame = failedFrame(
      `Blocked by F5 at ${url} (HTTP 200, support ID ${SUPPORT_ID})`,
    );
    const rows = failureRows(frame);
    expect(rows.length).toBeLessThanOrEqual(MAX_FAILURE_ROWS);
    expect(frame.join('\n')).toContain('Blocked by F5');
    expect(frame.join('\n')).toContain(`support ID ${SUPPORT_ID})`);
    expect(frame.join('\n')).toContain('Run log:');
  });

  it('shows a short error on one row and leaves the step rows alone', () => {
    const frame = failedFrame('page.click: Timeout 30000ms exceeded.');
    expect(failureRows(frame)).toHaveLength(1);
    expect(frame.join('\n')).not.toContain('…');
  });

  it('ends a cut message with an ellipsis', () => {
    const frame = failedFrame(`boom ${'word '.repeat(80)}`);
    const rows = failureRows(frame);
    expect(rows).toHaveLength(MAX_FAILURE_ROWS);
    expect(rows.at(-1)).toContain('…');
  });

  it('fits every line of the frame in the width', () => {
    const long = `Blocked by F5 at https://shop.test/${'b'.repeat(2048)} (HTTP 200, support ID ${SUPPORT_ID})`;
    for (const message of [long, callLog.join('\n'), `x${'y'.repeat(500)}`]) {
      for (const line of failedFrame(message)) {
        expect(cellWidth(line)).toBeLessThanOrEqual(SIZE.columns);
      }
    }
  });
});
