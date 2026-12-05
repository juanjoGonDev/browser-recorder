import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import type { LibraryCertificateView } from '../../../src/tui/domain/app-views.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const BASE = 'JUAN JOSE GARCIA LOPEZ - PERSONAL';

function certificate(
  label: string,
  status: LibraryCertificateView['status'],
): LibraryCertificateView {
  return {
    id: label,
    origins: ['https://www1.agenciatributaria.gob.es'],
    label,
    status,
    daysLeft: 5,
  };
}

function rows(
  columns: number,
  entries: readonly [string, LibraryCertificateView][],
): string[] {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: entries.map(([name, cert]) =>
        validEntry(name, name, { certificate: cert }),
      ),
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'browse' },
      error: null,
      certificateNotice: null,
      timing: RECORDED_TIMING,
    },
  };
  const frame = renderApp(state, { columns, rows: 24 }, false);
  return frame.filter((line) => /^│ [ ❯] (alpha|bravo)/u.test(line));
}

const PAIR: [string, LibraryCertificateView][] = [
  ['alpha', certificate(`${BASE} (2)`, 'expired')],
  ['bravo', certificate(BASE, 'expiring-soon')],
];

/** The certificate text of a row: from its marker up to the duration. */
function cellOf(row: string): string {
  return /([!✓] .*?)\s+1:05/u.exec(row)?.[1] ?? '';
}

describe('src/tui/render/screens/library-rows.ts certificate cell', () => {
  for (const columns of [80, 200]) {
    it(`tells two near-identical certificates apart at ${String(columns)} columns`, () => {
      const [first = '', second = ''] = rows(columns, PAIR);
      expect(cellOf(first)).not.toBe(cellOf(second));
      expect(first).toContain('(2)');
      expect(first).toContain('expired');
      expect(second).toContain('expiring');
    });
  }

  it('shows the whole label and status at 200 columns', () => {
    const [first = ''] = rows(200, PAIR);
    expect(first).toContain(`! ${BASE} (2) (expired)`);
  });

  it('is wider at 200 columns than at 80', () => {
    const narrow = cellOf(rows(80, PAIR)[0] ?? '');
    const wide = cellOf(rows(200, PAIR)[0] ?? '');
    expect(narrow).not.toBe('');
    expect(wide.length).toBeGreaterThan(narrow.length);
  });

  it('keeps both ends of a long label that has no duplicate marker', () => {
    const [first = '', second = ''] = rows(80, [
      ['alpha', certificate('ACME SL REPRESENTANTE LEGAL 2025 FNMT', 'valid')],
      ['bravo', certificate('ACME SL REPRESENTANTE LEGAL 2026 FNMT', 'valid')],
    ]);
    expect(cellOf(first)).not.toBe(cellOf(second));
    expect(first).toContain('ACME');
    expect(first).toContain('FNMT');
  });

  for (const columns of [60, 70, 80, 100, 120]) {
    it(`tells two duplicates that differ at their end apart at ${String(columns)} columns`, () => {
      const [first = '', second = ''] = rows(columns, [
        ['alpha', certificate(`${BASE} (2)`, 'expired')],
        [
          'bravo',
          certificate('JUAN JOSE GARCIA LOPEZ - EMPRESA (2)', 'expired'),
        ],
      ]);
      expect(cellOf(first)).not.toBe(cellOf(second));
      expect(cellOf(first)).toContain('(2)');
      expect(cellOf(second)).toContain('(2)');
    });
  }
});
