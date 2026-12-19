import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState, Screen } from '../../../src/tui/domain/app-state.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import { cellWidth, stripAnsi } from '../../../src/tui/render/layout.ts';
import { toFrameText } from '../../../src/tui/render/frame-text.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import {
  certificateView,
  clickAt,
  clicks,
  newRecordingScreen,
  recordingWith,
  validEntry,
  visibleIf,
} from '../../support/tui-fixtures.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';

const SIZE = { columns: 80, rows: 24 };

function on(screen: Screen, nowMs = 0): AppState {
  return { ...initialState(), screen, nowMs };
}

const library: Screen = {
  kind: 'library',
  entries: [
    validEntry('checkout', 'Checkout flow'),
    validEntry('login', 'Login', { durationMs: 12_000, stepCount: 3 }),
  ],
  cursor: { selected: 0, top: 0 },
  mode: { kind: 'browse' },
  error: null,
  certificateNotice: null,
  timing: RECORDED_TIMING,
};

const everyScreen: Screen[] = [
  initialState().screen,
  { kind: 'main-menu', selected: 0 },
  newRecordingScreen(),
  library,
  {
    kind: 'certificates',
    entries: [certificateView('a', 'Alpha')],
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
  },
];

describe('src/tui/render/render-app.ts', () => {
  it('never mentions the old engine name on any screen', () => {
    const failedSetup: Screen = {
      kind: 'setup',
      phase: 'failed',
      lines: [],
      manualCommand:
        'npm exec -y --package=patchright@1.63.0 -- patchright install chromium',
      exitCode: 1,
      browsers: [],
    };
    for (const screen of [...everyScreen, failedSetup]) {
      const text = renderApp(on(screen), SIZE, false).join('\n');
      expect(text.toLowerCase()).not.toContain('playwright');
    }
    expect(renderApp(on(failedSetup), SIZE, false).join('\n')).toContain(
      'patchright install chromium',
    );
  });

  it('renders the main menu as an 80x24 frame', () => {
    expect(
      renderApp(on({ kind: 'main-menu', selected: 0 }), SIZE, false).join('\n'),
    ).toMatchInlineSnapshot(`
      "╭─ browser-recorder ───────────────────────────────────────────────────────────╮
      │                                                                              │
      │   Record a browser session, replay it as a Patchright script.                │
      │                                                                              │
      │   ❯ New recording                                                            │
      │     Library                                                                  │
      │     Certificates                                                             │
      │     MCP                                                                      │
      │     Quit                                                                     │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      │                                                                              │
      ╰──────────────────────────────────────────────────────────────────────────────╯
       ↑↓ move  enter select  q quit                                                  "
    `);
  });

  it('renders the library as an 80x24 frame', () => {
    expect(renderApp(on(library), SIZE, false).join('\n'))
      .toMatchInlineSnapshot(`
        "╭─ Library ────────────────────────────────────────────────────────────────────╮
        │   Name                      Created          Browser          Duration Steps │
        │                                                        recorded timing · 1/2 │
        │ ❯ Checkout flow             2026-10-05 12:30                      1:05     7 │
        │   Login                     2026-10-05 12:30                      0:12     3 │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        ╰──────────────────────────────────────────────────────────────────────────────╯
         enter play h mode t steps e edit r name b browser c cert d del n new esc back  "
      `);
  });

  it('renders an empty library with the new hint', () => {
    const empty: Screen = { ...library, entries: [] };
    expect(renderApp(on(empty), SIZE, false).join('\n')).toContain(
      'Press n to create your first recording.',
    );
  });

  it('renders a replay with the running step highlighted at 80x24', () => {
    const screen: Screen = {
      kind: 'replay',
      browser: BRAVE_CHOICE,
      warnings: [],
      name: 'Checkout flow',
      events: clicks(6),
      startedAtMs: 0,
      timing: RECORDED_TIMING,
      view: {
        status: 'running',
        errorMessage: null,
        warnings: [],
        runDirectory: null,
        steps: [
          { index: 0, status: 'done', driftMs: 2 },
          { index: 1, status: 'done', driftMs: 5 },
          { index: 2, status: 'running', driftMs: null },
          { index: 3, status: 'pending', driftMs: null },
        ],
      },
    };
    expect(renderApp(on(screen, 4200), SIZE, false).join('\n'))
      .toMatchInlineSnapshot(`
        "╭─ Replay · Checkout flow ─────────────────────────────────────────────────────╮
        │ ▶ Running                                                00:04.200  step 3/6 │
        │ Brave · managed · recorded timing                                            │
        │ ──────────────────────────────────────────────────────────────────────────── │
        │ ✓ +00:00.000        click         Step 0                                +2ms │
        │ ✓ +00:01.000 ━━━    click         Step 1                                +5ms │
        │ ▶ +00:02.000 ━━━    click         Step 2                                     │
        │ · +00:03.000 ━━━    click         Step 3                                     │
        │ · +00:04.000 ━━━    click         Step 4                                     │
        │ · +00:05.000 ━━━    click         Step 5                                     │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        │                                                                              │
        ╰──────────────────────────────────────────────────────────────────────────────╯
         c cancel                                                                       "
      `);
  });

  it('renders a blocked replay with the block message and the run folder at 80x24', () => {
    const screen: Screen = {
      kind: 'replay',
      browser: BRAVE_CHOICE,
      warnings: [],
      name: 'Checkout flow',
      events: clicks(2),
      startedAtMs: 0,
      timing: RECORDED_TIMING,
      view: {
        status: 'failed',
        errorMessage:
          'Blocked by F5 at https://shop.test/login (HTTP 200, support ID 1234567890123)',
        warnings: [],
        runDirectory: '/library/checkout/runs/2026-03-05T14-07-09-123Z',
        steps: [
          { index: 0, status: 'running', driftMs: null },
          { index: 1, status: 'pending', driftMs: null },
        ],
      },
    };
    const lines = renderApp(on(screen, 900), SIZE, false);
    const text = lines.join('\n');
    expect(lines).toHaveLength(SIZE.rows);
    expect(text).toContain('✖ Blocked by F5 at https://shop.test/login');
    expect(text).toContain('1234567890123)');
    expect(text).not.toContain('…');
    expect(text).toContain(
      'Run log: /library/checkout/runs/2026-03-05T14-07-09-123Z',
    );
    expect(text).not.toContain('\u001b');
  });

  it('is a pure function of state and size', () => {
    const state = on(library, 123);
    expect(renderApp(state, SIZE, true)).toEqual(renderApp(state, SIZE, true));
  });

  it('renders a replay with a run folder as a pure function of state and size', () => {
    const replay: Screen = {
      kind: 'replay',
      browser: BRAVE_CHOICE,
      warnings: [],
      name: 'Checkout flow',
      events: clicks(2),
      startedAtMs: 0,
      timing: RECORDED_TIMING,
      view: {
        status: 'succeeded',
        errorMessage: null,
        warnings: [],
        runDirectory: '/library/checkout/runs/2026-03-05T14-07-09-123Z',
        steps: [
          { index: 0, status: 'done', driftMs: 0 },
          { index: 1, status: 'done', driftMs: 0 },
        ],
      },
    };
    const state = on(replay, 123);
    const first = renderApp(state, SIZE, true);
    expect(first).toEqual(renderApp(state, SIZE, true));
    expect(first.join('\n')).toContain('2026-03-05T14-07-09-123Z');
  });

  it('fills exactly the terminal: one line per row, every line one terminal wide', () => {
    for (const screen of everyScreen) {
      for (const size of [
        SIZE,
        { columns: 120, rows: 40 },
        { columns: 44, rows: 12 },
      ]) {
        const lines = renderApp(on(screen), size, true);
        expect(lines).toHaveLength(size.rows);
        expect(lines.map(cellWidth)).toEqual(
          Array.from({ length: size.rows }, () => size.columns),
        );
      }
    }
  });

  it('draws no escape sequence when color is off', () => {
    for (const screen of everyScreen) {
      expect(renderApp(on(screen), SIZE, false).join('')).not.toContain(
        '\u001b',
      );
    }
  });

  it('draws the same text with and without color', () => {
    const colored = renderApp(on(library), SIZE, true).map(stripAnsi);
    expect(colored.join('\n')).toContain('Checkout flow');
    expect(colored.join('\n')).toContain('╭─ Library');
  });

  it('fits a resized terminal and keeps the selection visible', () => {
    const entries = Array.from({ length: 30 }, (_, i) =>
      validEntry(`r${String(i)}`, `Rec ${String(i)}`),
    );
    const state = on({
      ...library,
      entries,
      cursor: { selected: 20, top: 0 },
    });
    const small = renderApp(state, { columns: 60, rows: 12 }, false);
    expect(small).toHaveLength(12);
    expect(small.join('\n')).toContain('Rec 20');
    const big = renderApp(state, { columns: 100, rows: 40 }, false);
    expect(big).toHaveLength(40);
    expect(big.join('\n')).toContain('Rec 20');
    expect(big.join('\n')).toContain('Rec 0');
  });

  it('asks for a bigger terminal instead of breaking the layout', () => {
    const lines = renderApp(on(library), { columns: 30, rows: 8 }, false);
    expect(lines).toHaveLength(8);
    expect(lines.join('\n')).toContain('Terminal too small');
    expect(lines.map(cellWidth)).toEqual(Array.from({ length: 8 }, () => 30));
  });

  it('puts the key hints of the screen on the last row', () => {
    const lines = renderApp(
      on({ kind: 'main-menu', selected: 0 }),
      SIZE,
      false,
    );
    expect(lines.at(-1)).toContain('↑↓ move');
    expect(lines.at(-1)).toContain('q quit');
  });

  it('lists the steps of every branch of a replay in run order and marks skipped ones', () => {
    const recording = recordingWith([
      clickAt(0, 'First'),
      visibleIf(1000, [clickAt(2000, 'Accept')], [clickAt(3000, 'Decline')]),
    ]);
    const state = appReducer(initialState(), {
      type: 'replay-started',
      recording,
      warnings: [],
      timing: RECORDED_TIMING,
      view: {
        status: 'running',
        errorMessage: null,
        warnings: [],
        runDirectory: null,
        steps: [
          { index: 0, status: 'done', driftMs: 0 },
          { index: 1, status: 'done', driftMs: 0 },
          { index: 2, status: 'skipped', driftMs: null },
          { index: 3, status: 'running', driftMs: null },
        ],
      },
    });
    const lines = renderApp(state, SIZE, false).map(stripAnsi);
    expect(lines[1]).toContain('step 4/4');
    expect(lines.find((line) => /click +Accept/u.test(line))).toMatch(
      /│ – .*click .*Accept .*skipped │/u,
    );
    expect(lines.find((line) => /click +Decline/u.test(line))).toMatch(/│ ▶ /u);
  });
});

describe('src/tui/render/frame-text.ts', () => {
  it('writes from the home position and clears the rest of every line', () => {
    expect(toFrameText(['one', 'two'])).toBe(
      '\u001b[H' + 'one\u001b[K\r\ntwo\u001b[K' + '\u001b[J',
    );
  });

  it('does not end the last line with a newline, so the terminal never scrolls', () => {
    expect(toFrameText(['only']).endsWith('\r\n\u001b[J')).toBe(false);
    expect(toFrameText([])).toBe('\u001b[H\u001b[J');
  });
});
