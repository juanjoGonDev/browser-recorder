import { describe, expect, it } from 'vitest';

import type {
  CertificatesMode,
  CertificatesScreen,
} from '../../../src/tui/domain/app-state.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderCertificatesScreen } from '../../../src/tui/render/screens/certificates-screen.ts';
import { describeCertificateStatus } from '../../../src/tui/render/certificate-status-label.ts';
import { renderStatusBar } from '../../../src/tui/render/status-bar.ts';
import { createStyle } from '../../../src/tui/render/ansi.ts';
import { plainContext } from '../../support/render-context.ts';
import { PENDING_IMPORT, certificateView } from '../../support/tui-fixtures.ts';

const ENTRIES = [
  certificateView('a', 'Alpha', { commonName: 'Alpha Person' }),
  certificateView('b', 'Bravo', {
    status: 'expiring-soon',
    daysLeft: 10,
    validTo: '2026-12-13T00:00:00.000Z',
  }),
  certificateView('c', 'Charlie', {
    status: 'expired',
    daysLeft: 0,
    validTo: '2026-01-02T00:00:00.000Z',
  }),
];

function screen(
  overrides: Partial<CertificatesScreen> = {},
): CertificatesScreen {
  return {
    kind: 'certificates',
    entries: ENTRIES,
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
    ...overrides,
  };
}

function textOf(view: { body: readonly string[] }): string {
  return view.body.join('\n');
}

function modeScreen(mode: CertificatesMode): CertificatesScreen {
  return screen({ mode });
}

describe('src/tui/render/certificate-status-label.ts', () => {
  it('words each status, with the days left when expiring soon', () => {
    expect(describeCertificateStatus('valid', 300)).toBe('valid');
    expect(describeCertificateStatus('expiring-soon', 10)).toBe(
      'expiring soon (10 days)',
    );
    expect(describeCertificateStatus('expiring-soon', 1)).toBe(
      'expiring soon (1 day)',
    );
    expect(describeCertificateStatus('expired', 0)).toBe('expired');
  });
});

describe('src/tui/render/screens/certificates-screen.ts', () => {
  it('lists label, common name, expiry and the status of each row', () => {
    const lines = renderCertificatesScreen(screen(), plainContext()).body;
    const row = (label: string): string =>
      lines.find((line) => line.includes(label)) ?? '';
    expect(row('Alpha')).toContain('Alpha Person');
    expect(row('Alpha')).toContain('2027-10-05');
    expect(row('Alpha')).toContain('valid');
    expect(row('Bravo')).toContain('2026-12-13');
    expect(row('Bravo')).toContain('expiring soon (10 days)');
    expect(row('Charlie')).toContain('2026-01-02');
    expect(row('Charlie')).toContain('expired');
  });

  it('marks the selected row and fits every line in the frame', () => {
    const context = plainContext();
    const view = renderCertificatesScreen(
      screen({ cursor: { selected: 1, top: 0 } }),
      context,
    );
    expect(view.body.find((line) => line.includes('Bravo'))).toContain('❯');
    for (const line of view.body) {
      expect(cellWidth(line)).toBeLessThanOrEqual(context.width);
    }
  });

  it('shows the empty state with the import hint', () => {
    const view = renderCertificatesScreen(
      screen({ entries: [] }),
      plainContext(),
    );
    expect(textOf(view)).toContain('No certificates yet.');
    expect(textOf(view)).toContain('Press i to import a .p12 or .pfx file.');
  });

  it('offers import, rename, delete and back as key hints within 80 columns', () => {
    const view = renderCertificatesScreen(screen(), plainContext());
    expect(view.hints.map((hint) => hint.key)).toEqual([
      '↑↓',
      'i',
      'r',
      'd',
      'esc',
    ]);
    const bar = renderStatusBar(view.hints, 80, createStyle(false));
    expect(cellWidth(bar)).toBeLessThanOrEqual(80);
    expect(bar).toContain('i import');
  });

  it('never renders a NIF or DNI found in a common name', () => {
    const cert = certificateView('n', 'Ana', {
      commonName: 'GARCIA LOPEZ ANA - NIF 12345678Z',
    });
    const text = textOf(
      renderCertificatesScreen(screen({ entries: [cert] }), plainContext()),
    );
    expect(text).toContain('GARCIA LOPEZ ANA');
    expect(text).not.toContain('12345678Z');
    const nie = certificateView('m', 'Maria', {
      commonName: 'MARIA X1234567L',
    });
    expect(
      textOf(
        renderCertificatesScreen(screen({ entries: [nie] }), plainContext()),
      ),
    ).not.toContain('X1234567L');
  });

  it('shows an inline error with the list', () => {
    const view = renderCertificatesScreen(
      screen({ error: 'Vault unreadable.' }),
      plainContext(),
    );
    expect(textOf(view)).toContain('Vault unreadable.');
  });

  it('wraps a long error instead of clipping it', () => {
    const message = 'The vault could not be read. '.repeat(5).trim();
    const text = textOf(
      renderCertificatesScreen(screen({ error: message }), plainContext()),
    );
    expect(text.replaceAll(/\s+/gu, ' ')).toContain(message.slice(-30));
  });

  it('shows the delete prompt with the usage count and defaults to no', () => {
    const view = renderCertificatesScreen(
      modeScreen({
        kind: 'confirm-delete',
        id: 'a',
        label: 'Alpha',
        assignedCount: 2,
      }),
      plainContext(),
    );
    const text = textOf(view);
    expect(text).toContain('Delete "Alpha"?');
    expect(text).toContain('2 recordings use it');
    expect(text).toContain('[y/N]');
    expect(view.hints.map((hint) => hint.label)).toEqual(['delete', 'keep']);
  });

  it('words the usage count for one recording and for none', () => {
    const prompt = (assignedCount: number): string =>
      textOf(
        renderCertificatesScreen(
          modeScreen({
            kind: 'confirm-delete',
            id: 'a',
            label: 'Alpha',
            assignedCount,
          }),
          plainContext(),
        ),
      );
    expect(prompt(1)).toContain('1 recording uses it');
    expect(prompt(0)).toContain('Delete "Alpha"?');
    expect(prompt(0)).not.toMatch(/uses? it/u);
  });

  it('shows the rename field prefilled with the label', () => {
    const view = renderCertificatesScreen(
      modeScreen({ kind: 'rename', id: 'a', field: emptyField('Alpha') }),
      plainContext(),
    );
    expect(textOf(view)).toContain('Rename: Alpha');
    expect(view.hints.map((hint) => hint.key)).toEqual(['enter', 'esc']);
  });
});

describe('src/tui/render/screens/certificate-import-form.ts', () => {
  const source = (password: string, focus: 'path' | 'password' = 'password') =>
    modeScreen({
      kind: 'import-source',
      path: emptyField('/certs/id.p12'),
      password: emptyField(password),
      focus,
    });

  it('step 1 shows the path and a masked password, never the value', () => {
    const view = renderCertificatesScreen(source('hunter2'), plainContext());
    const text = textOf(view);
    expect(text).toContain('/certs/id.p12');
    expect(text).toContain('•••••••');
    expect(text).not.toContain('hunter2');
    expect(view.title).toBe('Import certificate');
  });

  it('step 1 shows an inline error and its key hints', () => {
    const view = renderCertificatesScreen(
      { ...source(''), error: 'Wrong password.' },
      plainContext(),
    );
    expect(textOf(view)).toContain('Wrong password.');
    expect(view.hints.map((hint) => hint.key)).toEqual(['tab', 'enter', 'esc']);
  });

  it('step 2 shows the prefilled label and the read-only preview', () => {
    const view = renderCertificatesScreen(
      modeScreen({
        kind: 'import-label',
        token: 't',
        label: emptyField('ANA GARCIA LOPEZ'),
        preview: PENDING_IMPORT.preview,
      }),
      plainContext(),
    );
    const text = textOf(view);
    expect(text).toContain('ANA GARCIA LOPEZ');
    expect(text).toContain('2027-10-05');
    expect(text).toContain('valid');
    expect(view.hints.map((hint) => hint.label)).toEqual(['save', 'cancel']);
  });

  it('step 2 hides an identifier that a common name carries', () => {
    const view = renderCertificatesScreen(
      modeScreen({
        kind: 'import-label',
        token: 't',
        label: emptyField('ANA'),
        preview: {
          ...PENDING_IMPORT.preview,
          commonName: 'ANA GARCIA - 12345678Z',
        },
      }),
      plainContext(),
    );
    expect(textOf(view)).not.toContain('12345678Z');
  });

  it('wraps a long inline error whole instead of clipping it', () => {
    const message =
      'There is no usable OS keystore on this system, so the certificate cannot be stored safely.';
    const view = renderCertificatesScreen(
      { ...source(''), error: message },
      plainContext(),
    );
    const text = textOf(view).replaceAll(/\s+/gu, ' ');
    expect(text).toContain(message);
    expect(text).not.toContain('…');
  });
});
