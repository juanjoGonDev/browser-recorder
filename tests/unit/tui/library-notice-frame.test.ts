import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const AEAT = [
  'https://www1.agenciatributaria.gob.es',
  'https://www2.agenciatributaria.gob.es',
  'https://sede.agenciatributaria.gob.es',
];
const ADVICE_TAIL = 'assign it with c in the Library.';

function frameWith(
  origins: readonly string[],
  size: { columns: number; rows: number },
): string[] {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: [
        validEntry('checkout', 'Checkout AEAT'),
        validEntry('invoices', 'Invoices'),
      ],
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'browse' },
      error: null,
      certificateNotice: certificateRequestNotice(origins),
      timing: RECORDED_TIMING,
    },
  };
  return renderApp(state, size, false);
}

const flat = (frame: readonly string[]): string =>
  frame
    .join(' ')
    .replace(/[│┌┐└┘─]/gu, ' ')
    .replace(/\s+/gu, ' ');

describe('src/tui/render/screens/library-screen.ts long notice frames', () => {
  it('keeps the notice, the header and a row for 3 AEAT origins at 40x10', () => {
    const text = flat(frameWith(AEAT, { columns: 40, rows: 10 }));
    expect(text).toContain('https://www1.agenciatributa');
    expect(text).toContain(ADVICE_TAIL);
    expect(text).toContain('Name');
    expect(text).toContain('Checkout AEAT');
  });

  it('keeps the notice, the header and a row for 12 short origins at 80x10', () => {
    const origins = Array.from(
      { length: 12 },
      (_, index) => `https://s${String(index)}.test`,
    );
    const text = flat(frameWith(origins, { columns: 80, rows: 10 }));
    expect(text).toContain('https://s0.test');
    expect(text).toContain(ADVICE_TAIL);
    expect(text).toContain('Name');
    expect(text).toContain('Checkout AEAT');
  });

  it('shows a short notice whole, as before', () => {
    const text = flat(
      frameWith(['https://a.test', 'https://b.test'], {
        columns: 80,
        rows: 24,
      }),
    );
    expect(text).toContain('https://a.test and https://b.test asked for');
    expect(text).toContain('Invoices');
  });
});
