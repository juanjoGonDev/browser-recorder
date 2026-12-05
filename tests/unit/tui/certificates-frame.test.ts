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
const endsWithMark = (line: string): boolean =>
  line.slice(0, -1).trimEnd().endsWith('…');
/**
 * The error's own rows: from its `✖` row to the selected row or the bottom
 * border. True when only its last row ends with the cut mark, so a clipped
 * label never counts.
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
const MINIMUM = { columns: 40, rows: 10 };
/** 59 double-width characters: valid (at most 60) and 118 cells wide. */
const DOUBLE_WIDTH_LABEL =
  '請求書の自動化テスト・月次締め処理の確認用の証明書です。法人代表者用の電子証明書、二〇二六年度版、更新済みです。追加分';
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
  return linesAt({ entries, mode, error, size: MINIMUM });
}

function linesAt(scene: {
  readonly entries: typeof ENTRIES;
  readonly mode: CertificatesMode;
  readonly error: string | null;
  readonly size: { readonly columns: number; readonly rows: number };
}): string[] {
  const { entries, mode, error, size } = scene;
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
  return renderApp(state, size, false);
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

  describe('with a double-width label in the delete question', () => {
    const label = DOUBLE_WIDTH_LABEL;
    const mode: CertificatesMode = {
      kind: 'confirm-delete',
      id: 'b',
      label,
      assignedCount: 3,
    };
    const cases = [
      { columns: 40, error: null },
      { columns: 41, error: null },
      { columns: 40, error: EPERM },
      { columns: 41, error: EPERM },
      { columns: 40, error: KEY_MISSING },
    ];

    for (const { columns, error } of cases) {
      const name = `${String(columns)}x10 ${error === null ? 'without' : 'with'} an error`;
      it(`cuts the label with a marker and keeps [y/N] at ${name}`, () => {
        const shown = linesAt({
          entries: ENTRIES,
          mode,
          error,
          size: { columns, rows: 10 },
        });
        const text = shown.join(' ').replace(/[│╭╮╰╯─]/gu, ' ');
        expect(shown).toHaveLength(10);
        expect(text.replace(/\s+/gu, ' ')).toContain('[y/N]');
        expect(text).toMatch(/Delete "請[^"]*…"\?/u);
        expect(text).not.toContain('追加分');
      });
    }

    it('keeps a double-width label whole when it fits', () => {
      const short: CertificatesMode = { ...mode, label: '請求書の証明書' };
      const text = frame(ENTRIES, short, null);
      expect(text).toContain('Delete "請求書の証明書"?');
    });
  });

  describe('with free rows in the delete question', () => {
    const base = 'MARIA DEL CARMEN FERNANDEZ-RODRIGUEZ GARCIA';
    const duplicate = `${base} (2)`;
    const deleteOf = (label: string): CertificatesMode => ({
      kind: 'confirm-delete',
      id: 'b',
      label,
      assignedCount: 0,
    });
    const textAt = (label: string, columns: number, rows: number): string =>
      linesAt({
        entries: ENTRIES,
        mode: deleteOf(label),
        error: null,
        size: { columns, rows },
      })
        .join(' ')
        .replace(/[│╭╮╰╯─]/gu, ' ')
        .replace(/\s+/gu, ' ');

    it('keeps the whole label, with its duplicate marker, when the question fits', () => {
      expect(textAt(duplicate, 60, 24)).toContain(`Delete "${duplicate}"?`);
      expect(textAt(duplicate, 80, 24)).toContain(`Delete "${duplicate}"?`);
    });

    it('keeps two labels that differ only at the end apart at 40x10', () => {
      const first = textAt(base, 40, 10);
      const second = textAt(duplicate, 40, 10);
      expect(first).toContain('GARCIA"?');
      expect(second).toContain('GARCIA (2)"?');
    });

    it('keeps a one-cell label of 27 to 60 characters whole', () => {
      for (const length of [30, 40, 60]) {
        const label = 'ABCD '.repeat(length / 5 + 1).slice(0, length - 1) + 'Z';
        expect(textAt(label, 60, 24)).toContain(`Delete "${label}"?`);
      }
    });

    it('cuts the label before it cuts the error when both do not fit', () => {
      const text = linesAt({
        entries: ENTRIES,
        mode: {
          kind: 'confirm-delete',
          id: 'b',
          label: DOUBLE_WIDTH_LABEL,
          assignedCount: 1,
        },
        error: KEY_MISSING,
        size: { columns: 60, rows: 11 },
      })
        .join(' ')
        .replace(/[│╭╮╰╯─]/gu, ' ')
        .replace(/\s+/gu, ' ');
      expect(text).toContain(RECOVERY);
      expect(text).toContain('[y/N]');
      expect(text).toMatch(/Delete "請[^"]*…"\?/u);
    });

    it('cuts the label only when the rows run out, and never before the ellipsis space', () => {
      const label = `${'請'.repeat(11)} ${'求'.repeat(47)}`;
      const shown = linesAt({
        entries: ENTRIES,
        mode: {
          kind: 'confirm-delete',
          id: 'b',
          label,
          assignedCount: 3,
        },
        error: EPERM,
        size: MINIMUM,
      });
      const text = shown.join(' ').replace(/[│╭╮╰╯─]/gu, ' ');
      expect(text).toContain(`${'請'.repeat(11)}…"?`);
      expect(text).not.toContain(' …"');
      expect(text.replace(/\s+/gu, ' ')).toContain('[y/N]');
    });
  });

  it('keeps the end and the cursor of the rename field at 40x10', () => {
    const label =
      'RepresentanteLegalDeLaSociedadMercantilEjemploSLUnipersonal1';
    const mode: CertificatesMode = {
      kind: 'rename',
      id: 'b',
      field: emptyField(label),
    };
    expect(frame(ENTRIES, mode, null)).toMatch(/Rename: …\S*Unipersonal1▏/u);
    const short: CertificatesMode = { ...mode, field: emptyField('Legal SL') };
    expect(frame(ENTRIES, short, null)).toContain('Rename: Legal SL▏');
  });

  it('keeps the selected row ahead of the column header outside browse mode', () => {
    const error =
      'The certificate vault could not be written because another process keeps it open. Close every program that uses it, wait a moment and try again.';
    const mode: CertificatesMode = {
      kind: 'rename',
      id: 'b',
      field: emptyField('Representante legal'),
    };
    const text = frame(ENTRIES, mode, error);
    expect(text).toContain('❯ Represen');
    expect(text).not.toContain('Label');
  });
});
