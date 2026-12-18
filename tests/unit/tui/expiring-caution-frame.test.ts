import { describe, expect, it } from 'vitest';

import { expiringSoonMessage } from '../../../src/composition/certificate-messages.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import { clicks } from '../../support/tui-fixtures.ts';

const LONG_LABEL = 'Representante legal de la sociedad mercantil Ejemplo SL';

function replayFrame(
  warning: string,
  size: { columns: number; rows: number },
): string {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'replay',
      browser: BRAVE_CHOICE,
      warnings: [warning],
      name: 'checkout',
      events: clicks(10),
      startedAtMs: 0,
      timing: RECORDED_TIMING,
      view: {
        status: 'running',
        errorMessage: null,
        warnings: [],
        runDirectory: null,
        steps: [{ index: 0, status: 'running', driftMs: null }],
      },
    },
    nowMs: 900,
  };
  return renderApp(state, size, false).join('\n');
}

describe('src/tui/render/warning-lines.ts expiring-soon caution in frames', () => {
  it('shows the day count for a 55-character label at 80x24', () => {
    const frame = replayFrame(expiringSoonMessage(LONG_LABEL, 5), {
      columns: 80,
      rows: 24,
    });
    expect(frame).toContain('5 days.');
    expect(frame).toContain('The certificate "Representante');
  });

  it('shows the day count for a short label at 40x10', () => {
    const frame = replayFrame(expiringSoonMessage('FNMT personal', 5), {
      columns: 40,
      rows: 10,
    });
    expect(frame).toContain('5 days.');
  });

  it('shows the day count for the long label at 40x10', () => {
    const frame = replayFrame(expiringSoonMessage(LONG_LABEL, 12), {
      columns: 40,
      rows: 10,
    });
    expect(frame).toContain('12 days.');
  });

  it('leaves a caution that fits untouched', () => {
    const frame = replayFrame(expiringSoonMessage('FNMT', 3), {
      columns: 80,
      rows: 24,
    });
    expect(frame).toContain('! The certificate "FNMT" expires in 3 days.');
  });
});
