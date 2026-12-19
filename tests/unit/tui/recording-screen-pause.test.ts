import { describe, expect, it } from 'vitest';

import type { RecordingScreen } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { renderRecordingScreen } from '../../../src/tui/render/screens/recording-screen.ts';
import { plainContext } from '../../support/render-context.ts';
import { clicks, recordingScreen } from '../../support/tui-fixtures.ts';

const SMALL = { columns: 40, rows: 10 } as const;

function bodyOf(
  screen: RecordingScreen,
  nowMs = 0,
  size: { width?: number; height?: number } = {},
): string {
  return renderRecordingScreen(
    screen,
    plainContext({ nowMs, ...size }),
  ).body.join('\n');
}

function hintKeys(screen: RecordingScreen): string[] {
  return renderRecordingScreen(screen, plainContext()).hints.map(
    (hint) => hint.key,
  );
}

function hintLabel(screen: RecordingScreen, key: string): string | undefined {
  return renderRecordingScreen(screen, plainContext()).hints.find(
    (hint) => hint.key === key,
  )?.label;
}

function frame(screen: RecordingScreen): string[] {
  return renderApp({ ...initialState(), screen }, SMALL, false);
}

const PAUSED = recordingScreen({ startedAtMs: 1000, pausedAtMs: 8000 });

describe('src/tui/render/screens/recording-screen.ts pause and restart', () => {
  it('shows PAUSED instead of REC and freezes the elapsed clock', () => {
    const early = bodyOf(PAUSED, 8000);
    expect(early).toContain('PAUSED');
    expect(early).not.toContain('REC');
    expect(early).toContain('00:07.000');
    expect(bodyOf(PAUSED, 38_000)).toContain('00:07.000');
  });

  it('keeps counting while recording and continues after a resume', () => {
    expect(bodyOf(recordingScreen({ startedAtMs: 1000 }), 8000)).toContain(
      '00:07.000',
    );
    const resumed = recordingScreen({ startedAtMs: 31_000 });
    expect(bodyOf(resumed, 38_000)).toContain('00:07.000');
    expect(bodyOf(resumed, 38_000)).toContain('REC');
  });

  it('asks before starting over with the consequence and a default of no', () => {
    const asking = recordingScreen({
      pausedAtMs: 1,
      isConfirmingRestart: true,
      events: clicks(3),
    });
    const view = bodyOf(asking);
    expect(view).toContain('Start over');
    expect(view).toContain('same setup');
    expect(view).toContain('discarded');
    expect(view).toContain('[y/N]');
    expect(hintKeys(asking)).toEqual(['y', 'n']);
  });

  it('shows the whole restart confirm at the smallest size', () => {
    const asking = recordingScreen({
      pausedAtMs: 1,
      isConfirmingRestart: true,
      events: clicks(30),
    });
    const lines = frame(asking);
    expect(lines).toHaveLength(SMALL.rows);
    const text = lines.join('\n');
    expect(text).toContain('Start over');
    expect(text).toContain('[y/N]');
  });

  it('keeps the answer visible with several warnings at the smallest size', () => {
    const asking = recordingScreen({
      pausedAtMs: 1,
      isConfirmingRestart: true,
      warnings: [
        'Chrome is unavailable; using bundled Chromium',
        'The selected browser profile could not be copied',
      ],
      events: clicks(30),
    });
    const text = frame(asking).join('\n');
    expect(text).toContain('[y/N]');
  });

  it('compacts only excess warnings to keep confirmation visible at 36x7', () => {
    const asking = recordingScreen({
      pausedAtMs: 1,
      isConfirmingRestart: true,
      warnings: [
        'Browser warning one',
        'Browser warning two',
        'Browser warning three',
        'Browser warning four',
      ],
    });
    const body = renderRecordingScreen(
      asking,
      plainContext({ width: 36, height: 7 }),
    ).body;
    const text = body.join('\n');

    expect(body.length).toBeLessThanOrEqual(7);
    expect(text).toContain('[y/N]');
    expect(text).toContain('Browser warning one');
    expect(text).toContain('2 warnings hidden');
  });

  it('shows a restarting banner, an empty timeline and elapsed zero', () => {
    const restarting = recordingScreen({
      isRestarting: true,
      pausedAtMs: 500,
      startedAtMs: 0,
    });
    const view = bodyOf(restarting, 90_000);
    expect(view).toContain('Starting over');
    expect(view).toContain('00:00.000');
    expect(view).toContain('0 events');
    expect(hintKeys(restarting)).toEqual([]);
  });

  it('keeps restart progress visible when long warnings fill a small frame', () => {
    const restarting = recordingScreen({
      isRestarting: true,
      warnings: [
        'browser profile warning '.repeat(3),
        'certificate caution warning '.repeat(3),
        'browser copy warning '.repeat(3),
        'another profile warning '.repeat(3),
      ],
    });
    const lines = frame(restarting);

    expect(lines).toHaveLength(SMALL.rows);
    expect(lines.join('\n')).toContain('Starting over');
  });

  it('wraps the restart failure and offers only retry and discard', () => {
    const failed = recordingScreen({
      restartError:
        'Chrome could not be launched because the profile is locked',
      startedAtMs: 0,
    });
    const view = bodyOf(failed, 90_000);
    expect(view).toContain('Chrome could not be launched');
    expect(view).toContain('locked');
    expect(view).toContain('00:00.000');
    expect(hintKeys(failed)).toEqual(['r', 'x']);
  });

  it('adds save to the hints while the failed restart kept events', () => {
    const retained = recordingScreen({
      restartError: 'close failed',
      events: clicks(2),
    });

    expect(hintKeys(retained)).toEqual(['r', 's', 'x']);
    expect(hintLabel(retained, 's')).toBe('save');
  });

  it('does not show REC or PAUSED after a restart failure', () => {
    const firstLine = bodyOf(
      recordingScreen({ restartError: 'launch failed' }),
    ).split('\n')[0];
    expect(firstLine).toContain('FAILED');
    expect(firstLine).not.toContain('REC');
    expect(firstLine).not.toContain('PAUSED');
  });

  it('cuts a long failure with an ellipsis and never grows the frame at 40x10', () => {
    const failed = recordingScreen({
      restartError: 'launch failed '.repeat(40),
      events: clicks(30),
    });
    const lines = frame(failed);
    expect(lines).toHaveLength(SMALL.rows);
    expect(lines.every((line) => cellWidth(line) === SMALL.columns)).toBe(true);
    const body = renderRecordingScreen(
      failed,
      plainContext({ width: 36, height: 7 }),
    ).body;
    expect(body.length).toBeLessThanOrEqual(7);
    expect(body.at(-1)).toMatch(/…$/u);
  });

  it('names the crash, suggests pausing to start over or stopping, and keeps the events', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      events: clicks(2),
    });
    const view = bodyOf(crashed);
    expect(view).toContain('crashed');
    expect(view).toContain('pause and start over');
    expect(view).toContain('stop and save');
    expect(view).toContain('Step 1');
  });

  it('keeps the crash notice inside the small frame without losing the keys', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      events: clicks(30),
    });
    const lines = frame(crashed);
    expect(lines).toHaveLength(SMALL.rows);
    expect(lines.at(-1)).toContain('s stop and save');
    expect(lines.at(-1)).toContain('x discard');
  });

  it('keeps a compact crash notice when warnings leave one banner row', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      warnings: ['one', 'two', 'three', 'four', 'five'],
      events: clicks(1),
    });
    const body = renderRecordingScreen(
      crashed,
      plainContext({ width: 36, height: 7 }),
    ).body;
    const lines = frame(crashed);

    expect(lines.join('\n')).toContain('Page crashed');
    expect(body.length).toBeLessThanOrEqual(7);
  });

  it('uses restart and save keys in the compact notice while paused', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      pausedAtMs: 1,
      warnings: ['one', 'two', 'three', 'four', 'five'],
      events: clicks(1),
    });
    const body = renderRecordingScreen(
      crashed,
      plainContext({ width: 36, height: 7 }),
    ).body;
    const lines = frame(crashed);

    expect(lines.join('\n')).toContain('Page crashed: r restart, s save');
    expect(lines.join('\n')).not.toContain('p pause');
    expect(body.length).toBeLessThanOrEqual(7);
  });

  it('keeps the compact crash notice visible beside a prompt and warnings', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      pausedAtMs: 1,
      pendingDialog: {
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: '',
      },
      promptText: { value: 'Juan', cursor: 4 },
      warnings: ['one', 'two', 'three', 'four', 'five'],
      events: clicks(1),
    });
    const body = renderRecordingScreen(
      crashed,
      plainContext({ width: 36, height: 7 }),
    ).body;
    const lines = frame(crashed);

    expect(lines.join('\n')).toContain('Page crashed');
    expect(lines.join('\n')).toContain('prompt dialog');
    expect(body.length).toBeLessThanOrEqual(7);
  });

  it('uses paused actions in the full crash notice too', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      pausedAtMs: 1,
    });
    const body = renderRecordingScreen(
      crashed,
      plainContext({ width: 40, height: 10 }),
    )
      .body.join(' ')
      .replace(/\s+/gu, ' ');

    expect(body).toContain('start over, or stop and save');
    expect(body).not.toContain('pause');
  });

  it('keeps every running recovery key in a 36-column compact notice', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      warnings: ['one', 'two', 'three', 'four', 'five'],
      events: clicks(1),
    });
    const lines = frame(crashed);

    expect(lines).toHaveLength(SMALL.rows);
    expect(lines.join('\n')).toContain('Page crashed: p → r restart, s save');
  });

  it('lets restart failure guidance take priority over a crash notice', () => {
    const failed = recordingScreen({
      hasCrashedPage: true,
      restartError: 'launch failed',
    });
    const view = renderRecordingScreen(
      failed,
      plainContext({ width: 40, height: 10 }),
    );

    expect(view.body.join('\n')).toContain('launch failed');
    expect(view.body.join('\n')).not.toContain('A page crashed');
    expect(hintKeys(failed)).toEqual(['r', 'x']);
  });

  it('lets the empty placeholder yield when a failure needs the last row', () => {
    const failed = recordingScreen({
      restartError: 'launch failed',
      warnings: ['one', 'two', 'three'],
    });
    const body = renderRecordingScreen(
      failed,
      plainContext({ width: 40, height: 7 }),
    ).body;

    expect(body.join('\n')).toContain('launch failed');
    expect(body.length).toBeLessThanOrEqual(7);
  });

  it('shows the full restart failure when it fits without an empty-timeline row', () => {
    const failure = `The browser could not start: ${'x'.repeat(55)} END-SENTINEL`;
    const failed = recordingScreen({ restartError: failure });
    const body = frame(failed).join('\n');

    expect(body).toContain('END-SENTINEL');
  });

  it('omits the prefix instead of truncating a failure that fits at 40x10', () => {
    const words = ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(30));
    const failed = recordingScreen({ restartError: words.join(' ') });
    const body = frame(failed).join('\n');

    expect(body).toContain(words[3]);
    expect(body).not.toContain('Could not start over');
  });

  it('keeps the prefix when the full restart failure fits', () => {
    const failed = recordingScreen({ restartError: 'launch failed' });
    const body = frame(failed).join('\n');

    expect(body).toContain('Could not start over: launch');
    expect(body).toContain('failed');
  });

  it('shows the prompt restart key and save prerequisite in a compact crash notice', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      pausedAtMs: 1,
      pendingDialog: {
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: '',
      },
    });
    const body = frame(crashed).join('\n');

    expect(body).toContain('Ctrl+R');
    expect(body).toContain('answer to save');
    expect(body).not.toContain('r restart, s save');
  });

  it('compacts only the warnings needed for a one-row restart failure', () => {
    const failed = recordingScreen({
      restartError: 'launch failed',
      warnings: ['one', 'two', 'three', 'four'],
    });
    const lines = frame(failed);

    expect(lines).toHaveLength(SMALL.rows);
    expect(lines.join('\n')).toContain('launch');
    expect(lines.join('\n')).toContain('failed');
    expect(lines.join('\n')).toContain('2 warnings hidden');
  });

  it('compacts warnings to keep a long restart failure whole when it fits', () => {
    const failed = recordingScreen({
      restartError: `The browser could not start: ${'x'.repeat(21)} END-SENTINEL`,
      warnings: ['one', 'two', 'three', 'four'],
    });
    const lines = frame(failed);

    expect(lines).toHaveLength(SMALL.rows);
    expect(lines.join('\n')).toContain('END-SENTINEL');
    expect(lines.join('\n')).toContain('warnings hidden');
  });

  it('labels the hints for each state', () => {
    expect(hintKeys(recordingScreen())).toEqual(['p', 's', 'x']);
    expect(hintLabel(recordingScreen(), 'p')).toBe('pause');
    expect(hintKeys(PAUSED)).toEqual(['p', 'r', 's', 'x']);
    expect(hintLabel(PAUSED, 'p')).toBe('continue');
    expect(hintLabel(PAUSED, 'r')).toBe('start over');
  });

  it('fits every hint of the paused state in 40 columns', () => {
    const last = frame(PAUSED).at(-1) ?? '';
    for (const key of ['p', 'r', 's', 'x']) {
      expect(last).toContain(` ${key} `);
    }
    expect(last).toContain('drop');
  });

  it('shows PAUSED in the 40x10 frame', () => {
    expect(frame(PAUSED).join('\n')).toContain('PAUSED');
  });

  it('lists the recording hints in the 40x10 frame', () => {
    const last = frame(recordingScreen()).at(-1) ?? '';
    expect(last).toContain('p pause');
    expect(last).toContain('s ');
    expect(last).toContain('x ');
    expect(last).not.toContain(' r ');
  });

  it('shows the start of the failure and the r and x hints in the 40x10 frame', () => {
    const failed = recordingScreen({
      restartError: 'launch failed '.repeat(40),
    });
    const lines = frame(failed);
    expect(lines.join('\n')).toContain('launch failed');
    expect(lines.at(-1)).toContain('r try again');
    expect(lines.at(-1)).toContain('x discard');
  });

  it('shows the crash message and the key hints in the 40x10 frame', () => {
    const crashed = recordingScreen({
      hasCrashedPage: true,
      events: clicks(1),
    });
    const lines = frame(crashed);
    expect(lines.join('\n')).toContain('crashed');
    expect(lines.at(-1)).toContain('p pause');
    expect(lines.at(-1)).toContain('s stop and save');
  });

  it('renders the same frame twice for the same state', () => {
    const view = recordingScreen({
      restartError: 'boom',
      hasCrashedPage: true,
    });
    expect(bodyOf(view, 5)).toEqual(bodyOf(view, 5));
  });
});
