import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type {
  AppState,
  LibraryMode,
  LibraryScreen,
} from '../../../src/tui/domain/app-state.ts';
import type { LibraryEntryView } from '../../../src/tui/domain/app-views.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import {
  BROWSER_VIEWS,
  certificateView,
  validEntry,
} from '../../support/tui-fixtures.ts';

const MINIMUM = { columns: 40, rows: 10 };
const LONG_NAME =
  'Presentación del modelo 303 de IVA trimestral para la sociedad Ejemplo SL 2026';
const EACCES =
  "EACCES: permission denied, scandir '/Users/ana/browser-recorder/recordings'";
const EPERM =
  "EPERM: operation not permitted, rename '/Users/ana/.nvm/versions/node/v22.19.0/lib/node_modules/browser-recorder/recordings/checkout-aeat' -> '/Users/ana/.nvm/versions/node/v22.19.0/lib/node_modules/browser-recorder/recordings/presentacion-del-modelo-303'";
const COLLISION = 'A recording named "Invoices" already exists.';
const FOLDER_BUSY =
  'The recording folder could not be removed because another process keeps it open. Close every program that uses the folder, wait a moment and try again.';
const AEAT = [
  'https://www1.agenciatributaria.gob.es',
  'https://www2.agenciatributaria.gob.es',
  'https://sede.agenciatributaria.gob.es',
];
const TWO_ENTRIES = [
  validEntry('checkout', 'Checkout AEAT'),
  validEntry('invoices', 'Invoices'),
];

function frame(
  overrides: Partial<LibraryScreen>,
  size = MINIMUM,
): readonly string[] {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: TWO_ENTRIES,
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'browse' },
      error: null,
      certificateNotice: null,
      timing: RECORDED_TIMING,
      ...overrides,
    },
  };
  return renderApp(state, size, false);
}

const text = (lines: readonly string[]): string =>
  lines
    .join(' ')
    .replace(/[│╭╮╰╯─]/gu, ' ')
    .replace(/\s+/gu, ' ');

const endsWithMark = (line: string): boolean =>
  line.slice(0, -1).trimEnd().endsWith('…');

/**
 * The error's own rows: from its `✖` row to the row that follows it (the
 * selected row or the bottom border). True when only its last row ends with
 * the cut mark, so a clipped row name or label never counts.
 */
function isCut(lines: readonly string[]): boolean {
  const start = lines.findIndex((line) => line.includes('✖'));
  if (start < 0) return false;
  const rest = lines.slice(start);
  const after = rest.findIndex(
    (line, index) =>
      index > 0 && (line.startsWith('│ ❯') || line.startsWith('╰')),
  );
  const rows = after < 0 ? rest : rest.slice(0, after);
  return (
    rows.slice(0, -1).every((row) => !endsWithMark(row)) &&
    endsWithMark(rows.at(-1) ?? '')
  );
}

const changeBrowser = (focus: 'browser' | 'profile'): LibraryMode => ({
  kind: 'change-browser',
  slug: 'checkout',
  current: BRAVE_CHOICE,
  focus,
  browsers: BROWSER_VIEWS,
  browserIndex: 0,
  profileIndex: 1,
});

const assignCertificate = (focus: 'certificate' | 'origins'): LibraryMode => ({
  kind: 'assign-certificate',
  slug: 'checkout',
  hasAssignment: true,
  focus,
  notice: 'The assigned certificate is no longer in the vault.',
  certificates: [certificateView('a', 'FNMT personal')],
  certificateIndex: 1,
  origins: emptyField('https://a.test https://b.test'),
});

describe('src/tui/render/screens/library-screen.ts action targets', () => {
  it('keeps the selected row that Enter replays beside an error and a notice', () => {
    const lines = frame({
      error: EACCES,
      certificateNotice: certificateRequestNotice(['https://secure.test']),
    });
    expect(text(lines)).toContain('❯ Checkout AEAT');
    expect(text(lines)).toContain('✖ EACCES: permission denied, scandir');
    expect(text(lines)).toContain("dings'");
  });

  it('cuts an error taller than the body after its first rows, with a marker', () => {
    const lines = frame({ error: EPERM });
    expect(text(lines)).toContain('❯ Checkout AEAT');
    expect(text(lines)).toContain('✖ EPERM: operation not permitted,');
    expect(isCut(lines)).toBe(true);
  });

  it('keeps the rename field beside a long rename error', () => {
    const lines = frame({
      mode: { kind: 'rename', field: emptyField(LONG_NAME) },
      error: EPERM,
    });
    expect(lines.some((line) => line.startsWith('│ Rename: '))).toBe(true);
    expect(text(lines)).toContain('✖ EPERM');
    expect(isCut(lines)).toBe(true);
  });

  it('keeps the end and the cursor of the rename field at 40x10', () => {
    const lines = frame({
      mode: { kind: 'rename', field: emptyField('Checkout AEAT') },
    });
    expect(text(lines)).toContain('Rename: Checkout AEAT▏');
  });

  it('keeps the end and the cursor of a long rename value, cutting its start', () => {
    const lines = frame({
      mode: { kind: 'rename', field: emptyField(LONG_NAME) },
    });
    expect(text(lines)).toMatch(/Rename: …[^…]*Ejemplo SL 2026▏/u);
  });

  it('keeps the end of a long rename value on a wide terminal too', () => {
    const lines = frame(
      { mode: { kind: 'rename', field: emptyField(LONG_NAME) } },
      { columns: 100, rows: 10 },
    );
    expect(text(lines)).toContain('Ejemplo SL 2026▏');
  });

  it('drops the picker note before the question that names the recording', () => {
    const error = 'Disk is busy. '.repeat(12);
    const size = { columns: 60, rows: 10 };
    const withNote = frame({ mode: assignCertificate('origins') }, size);
    expect(text(withNote)).toContain('no longer in the vault.');
    const lines = frame({ mode: assignCertificate('origins'), error }, size);
    expect(text(lines)).toContain('Certificate for "Checkout AEAT"');
    expect(text(lines)).not.toContain('no longer in the vault.');
  });

  it('keeps the unfocused profile that Enter saves', () => {
    const lines = frame({ mode: changeBrowser('browser'), error: COLLISION });
    expect(text(lines)).toContain('Browser ◂ Brave ▸ 1/2');
    expect(text(lines)).toContain('Profile Copy of Person 1');
  });

  it('keeps the unfocused certificate that Enter assigns', () => {
    const lines = frame({
      mode: assignCertificate('origins'),
      error: COLLISION,
    });
    expect(text(lines)).toContain('Certificate FNMT person');
    expect(text(lines)).toContain('Origins a.test https://b.test');
  });

  it('keeps the question naming the recording ahead of its row', () => {
    const lines = frame(
      {
        mode: changeBrowser('browser'),
        error: `${COLLISION} ${COLLISION} ${COLLISION}`,
      },
      { columns: 60, rows: 10 },
    );
    expect(text(lines)).toContain('Browser for "Checkout AEAT"');
    expect(text(lines)).not.toContain('❯ Checkout AEAT');
  });

  for (const mode of [
    { kind: 'confirm-delete' },
    { kind: 'rename', field: emptyField('Checkout') },
  ] as const) {
    it(`keeps the row that ${mode.kind} acts on ahead of the column header`, () => {
      const lines = frame({ mode, error: FOLDER_BUSY });
      expect(text(lines)).toContain('wait a moment and try again.');
      expect(text(lines)).toContain('❯ Checkout AEAT');
      expect(text(lines)).not.toContain('Name Duration Steps');
    });
  }

  it('keeps [y/N] in the delete prompt and cuts a long name instead', () => {
    const entries: LibraryEntryView[] = [validEntry('long', LONG_NAME)];
    const lines = frame({ entries, mode: { kind: 'confirm-delete' } });
    expect(text(lines)).toContain('Delete "Presentación');
    expect(text(lines)).toContain('…"? [y/N]');
  });

  it('keeps an origin of the notice in the rows the advice already needs', () => {
    const lines = frame({
      error: 'Rename failed: the name is already used.',
      certificateNotice: certificateRequestNotice(['https://secure.test']),
    });
    expect(text(lines)).toContain('! https://secure.test asked for a');
    expect(text(lines)).toContain('❯ Checkout AEAT');
  });
});

describe('src/tui/render/screens/library-screen.ts empty Library', () => {
  it('keeps the empty state and its hint beside a long notice', () => {
    const lines = frame({
      entries: [],
      certificateNotice: certificateRequestNotice(AEAT),
    });
    expect(text(lines)).toContain('No recordings yet.');
    expect(text(lines)).toContain('Press n to create');
    expect(text(lines)).toContain('assign it with c in the Library.');
  });

  it('shortens a twelve-origin notice beside a one-row error and keeps its advice', () => {
    const origins = Array.from(
      { length: 12 },
      (_, index) => `https://portal-${String(index)}.sede.example.gob.es`,
    );
    const lines = frame({
      entries: [],
      error: 'Could not read the recordings.',
      certificateNotice: certificateRequestNotice(origins),
    });
    expect(text(lines)).toContain('No recordings yet.');
    expect(text(lines)).toContain('✖ Could not read the recordings.');
    expect(text(lines)).toContain('assign it with c in the Library.');
  });

  it('cuts an error taller than the body with a marker instead of overflowing', () => {
    const lines = frame({ entries: [], error: EPERM });
    expect(text(lines)).toContain('✖ EPERM: operation not');
    expect(isCut(lines)).toBe(true);
  });
});
