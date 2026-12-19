import { describe, expect, it } from 'vitest';

import { cellWidth } from '../../../src/tui/render/layout.ts';
import { runLogLines } from '../../../src/tui/render/run-log-lines.ts';
import { plainContext } from '../../support/render-context.ts';

const DIRECTORY =
  '/Users/ana/.nvm/versions/node/v22.19.0/lib/node_modules/browser-recorder/recordings/checkout/runs/2026-12-05T10-11-12-345Z';

describe('src/tui/render/run-log-lines.ts', () => {
  it('wraps the whole path when the rows hold it', () => {
    const lines = runLogLines(DIRECTORY, 6, plainContext({ width: 36 }));
    expect(lines.join('').replace(/\s/gu, '')).toBe(
      `Runlog:${DIRECTORY}`.replace(/\s/gu, ''),
    );
  });

  it('shortens the start and keeps the run folder in one row', () => {
    const lines = runLogLines(DIRECTORY, 1, plainContext({ width: 36 }));
    expect(lines).toEqual(['Run log: …/2026-12-05T10-11-12-345Z']);
  });

  it('keeps more folders when the width allows', () => {
    const lines = runLogLines(DIRECTORY, 1, plainContext({ width: 50 }));
    expect(lines).toEqual([
      'Run log: …/checkout/runs/2026-12-05T10-11-12-345Z',
    ]);
  });

  it('cuts the start of a folder name wider than the row', () => {
    const lines = runLogLines(DIRECTORY, 1, plainContext({ width: 20 }));
    expect(cellWidth(lines[0] ?? '')).toBeLessThanOrEqual(20);
    expect(lines[0]?.endsWith('45Z')).toBe(true);
    expect(lines[0]).toContain('…');
  });

  it('splits Windows folders at their backslashes', () => {
    const windows =
      'C:\\Users\\ana\\recordings\\checkout\\runs\\2026-12-05T10-11';
    const lines = runLogLines(windows, 1, plainContext({ width: 36 }));
    expect(lines).toEqual(['Run log: …/runs/2026-12-05T10-11']);
  });

  it('shows no line without rows', () => {
    expect(runLogLines(DIRECTORY, 0, plainContext())).toEqual([]);
  });
});
