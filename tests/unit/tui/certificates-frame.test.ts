import { describe, expect, it } from 'vitest';

import { describeVaultFailure } from '../../../src/composition/certificate-messages.ts';
import type {
  AppState,
  CertificatesMode,
} from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { certificateView } from '../../support/tui-fixtures.ts';

const HOME = '/Users/juanjogonzalez';
const KEY_MISSING = describeVaultFailure(
  { kind: 'key-missing' },
  {
    platform: 'darwin',
    homeFolder: HOME,
    vaultFolder: `${HOME}/Library/Application Support/browser-recorder/certificates`,
  },
);
const RECOVERY = 'import the certificates again.';
const EPERM =
  "EPERM: operation not permitted, open '/Users/ana/Library/Application Support/browser-recorder/certificates/vault.json' while saving the label of the certificate";
/** A body row whose text, before the right border, ends with the cut mark. */
const isCut = (shown: readonly string[]): boolean =>
  shown.some((line) => line.slice(0, -1).trimEnd().endsWith('…'));
const MINIMUM = { columns: 40, rows: 10 };
const ENTRIES = [
  certificateView('a', 'FNMT personal'),
  certificateView('b', 'Representante legal Ejemplo SL'),
];

function frame(
  entries: typeof ENTRIES,
  mode: CertificatesMode,
  error: string | null,
): string {
  return lines(entries, mode, error)
    .join(' ')
    .replace(/[│╭╮╰╯─]/gu, ' ')
    .replace(/\s+/gu, ' ');
}

function lines(
  entries: typeof ENTRIES,
  mode: CertificatesMode,
  error: string | null,
): string[] {
  const state: AppState = {
    ...initialState(),
    screen: {
      kind: 'certificates',
      entries,
      cursor: { selected: 1, top: 0 },
      mode,
      error,
    },
  };
  return renderApp(state, MINIMUM, false);
}

describe('src/tui/render/screens/certificates-screen.ts at 40x10', () => {
  it('keeps the whole key-missing error on the empty list, without saying it is empty', () => {
    const text = frame([], { kind: 'browse' }, KEY_MISSING);
    expect(text).toContain(RECOVERY);
    expect(text).not.toContain('No certificates yet.');
  });

  it('says the vault is empty when nothing failed', () => {
    const text = frame([], { kind: 'browse' }, null);
    expect(text).toContain('No certificates yet.');
  });

  it('keeps the error and the selected row in browse mode', () => {
    const text = frame(ENTRIES, { kind: 'browse' }, KEY_MISSING);
    expect(text).toContain(RECOVERY);
    expect(text).toContain('❯ Represen');
  });

  it('keeps the error and the rename field in rename mode', () => {
    const text = frame(
      ENTRIES,
      { kind: 'rename', id: 'b', field: emptyField('Representante legal') },
      KEY_MISSING,
    );
    expect(text).toContain(RECOVERY);
    expect(text).toContain('Rename: Representante legal');
  });

  it('keeps the whole delete prompt for an unbroken 60-character label', () => {
    const label =
      'RepresentanteLegalDeLaSociedadMercantilEjemploSLUnipersonal1';
    const text = frame(
      ENTRIES,
      { kind: 'confirm-delete', id: 'b', label, assignedCount: 3 },
      null,
    );
    expect(text).toContain('assigned. [y/N]');
  });

  it('keeps the selected row that r and d act on beside an error taller than the body', () => {
    const error = `${EPERM} ${EPERM}`;
    const text = frame(ENTRIES, { kind: 'browse' }, error);
    expect(text).toContain('❯ Represen');
    expect(text).toContain('✖ EPERM: operation not permitted,');
    expect(isCut(lines(ENTRIES, { kind: 'browse' }, error))).toBe(true);
  });

  it('keeps the whole delete prompt and cuts the error beside it, inside the body', () => {
    const label =
      'RepresentanteLegalDeLaSociedadMercantilEjemploSLUnipersonal1';
    const shown = lines(
      ENTRIES,
      { kind: 'confirm-delete', id: 'b', label, assignedCount: 3 },
      EPERM,
    );
    const text = shown.join(' ').replace(/\s+/gu, ' ');
    expect(text).toContain('assigned. [y/N]');
    expect(text).toContain('✖ EPERM');
    expect(isCut(shown)).toBe(true);
    expect(shown.at(-2)?.startsWith('╰')).toBe(true);
  });

  it('cuts a long error on the empty list with a marker instead of overflowing', () => {
    const error = `${EPERM} ${EPERM}`;
    expect(frame([], { kind: 'browse' }, error)).toContain(
      '✖ EPERM: operation not',
    );
    expect(isCut(lines([], { kind: 'browse' }, error))).toBe(true);
  });
});
