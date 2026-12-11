import { describe, expect, it } from 'vitest';

import { expiringSoonMessage } from '../../../src/composition/certificate-messages.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import { clicks } from '../../support/tui-fixtures.ts';

const RUN = 'checkout/runs/2026-12-05T10-11-12-345Z';
const PNPM_GLOBAL = `/Users/ana/Library/pnpm/global/5/node_modules/browser-recorder/recordings/${RUN}`;
const NVM_GLOBAL = `/Users/ana/.nvm/versions/node/v22.19.0/lib/node_modules/browser-recorder/recordings/${RUN}`;
/** Two rows at 80 columns and three, the failure cap, at 40. */
const FAILURE =
  'page.click: Timeout 30000ms exceeded waiting for button Continuar to be visible';
const FAILURE_END = 'Continuar to be visible';
const NARROW = { columns: 40, rows: 10 };
const SIZES = [NARROW, { columns: 80, rows: 10 }] as const;

function frame(
  size: { columns: number; rows: number },
  runDirectory: string | null,
  warnings: readonly string[],
): string[] {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'replay',
      browser: BRAVE_CHOICE,
      warnings,
      name: 'checkout',
      events: clicks(40),
      startedAtMs: 0,
      timing: RECORDED_TIMING,
      view: {
        status: 'failed',
        errorMessage: FAILURE,
        warnings: [],
        runDirectory,
        steps: [{ index: 3, status: 'running', driftMs: null }],
      },
    },
    nowMs: 900,
  };
  return renderApp(state, size, false);
}

const flat = (lines: readonly string[]): string =>
  lines
    .join(' ')
    .replace(/[│╭╮╰╯─]/gu, ' ')
    .replace(/\s+/gu, ' ');

describe('src/tui/render/screens/replay-screen.ts failed replay priorities', () => {
  for (const size of SIZES) {
    for (const [name, path] of [
      ['a global pnpm install', PNPM_GLOBAL],
      ['an nvm install', NVM_GLOBAL],
    ] as const) {
      it(`shows both failure rows for ${name} at ${String(size.columns)}x${String(size.rows)}`, () => {
        const lines = frame(size, path, [
          expiringSoonMessage('FNMT personal', 5),
        ]);
        expect(lines).toHaveLength(size.rows);
        const text = flat(lines);
        expect(text).toContain('page.click: Timeout');
        expect(text).toContain(FAILURE_END);
      });
    }
  }

  it('keeps the run folder name when the failure leaves one row for the path', () => {
    const text = flat(frame(NARROW, PNPM_GLOBAL, []));
    expect(text).toContain('2026-12-05T10-11-12-345Z');
  });

  it('shows the whole path when everything fits', () => {
    const text = flat(frame({ columns: 200, rows: 24 }, PNPM_GLOBAL, []));
    expect(text).toContain(PNPM_GLOBAL);
  });

  it('keeps the run folder and drops the warnings when the rows run short', () => {
    const text = flat(
      frame(SIZES[1], NVM_GLOBAL, [
        'First launch note.',
        'Second launch note.',
        'Third launch note.',
      ]),
    );
    expect(text).toContain('Run log:');
    expect(text).toContain('2026-12-05T10-11-12-345Z');
    expect(text).toContain(FAILURE_END);
    expect(text).not.toContain('launch note');
  });

  it('shows the warnings when there is room for them and the folder', () => {
    const text = flat(
      frame({ columns: 80, rows: 24 }, NVM_GLOBAL, ['First launch note.']),
    );
    expect(text).toContain('First launch note.');
    expect(text).toContain('Run log:');
  });

  it('still prints no run log line when the replay made no folder', () => {
    const text = flat(frame(SIZES[1], null, []));
    expect(text).not.toContain('Run log');
  });
});
