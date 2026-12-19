import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type {
  AppState,
  AssignCertificateMode,
  CertificatesMode,
  NewRecordingScreen,
} from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { describeVaultFailure } from '../../../src/composition/certificate-messages.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import {
  BROWSER_VIEWS,
  PENDING_IMPORT,
  certificateView,
  newRecordingScreen,
  validEntry,
} from '../../support/tui-fixtures.ts';

const MINIMUM = { columns: 40, rows: 10 };
const DEBUG_REFUSAL =
  'DEBUG is set, so the browser would print its traffic, secrets included. Unset DEBUG and start browser-recorder again.';
const LONGEST_DEBUG_REFUSAL = describeVaultFailure(
  { kind: 'debug-logging-enabled' },
  { platform: 'darwin', vaultFolder: '/home/user/vault' },
);
const KEY_MISSING =
  'The vault key is gone from the macOS keychain. Delete the folder and import the certificates again.';
const ORIGINS_ERROR =
  'Enter at least one origin (for example https://portal.example.test).';
const ALPHA = certificateView('a', 'Alpha');
const LONG_PATH = `/Volumes/Backup/${'Certificados/2026/FNMT/'.repeat(12)}cert.p12`;
const LONG_DENIED = `Permission denied reading ${LONG_PATH}.`;

/** The frame stays 10 rows and a body row ends with the cut mark. */
function isCutInside(text: string): boolean {
  const rows = text.split('\n');
  const isCut = rows.some((row) => row.slice(0, -1).trimEnd().endsWith('…'));
  return (
    rows.length === MINIMUM.rows && isCut && (rows.at(-2) ?? '').startsWith('╰')
  );
}

function frame(state: AppState, size = MINIMUM): string {
  return renderApp(state, size, false).join('\n');
}

function flat(text: string): string {
  return text
    .replaceAll(/[│╭╮╰╯─]/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

function newRecording(overrides: Partial<NewRecordingScreen>): AppState {
  return {
    ...initialState(),
    screen: newRecordingScreen({
      browsers: BROWSER_VIEWS,
      certificates: [ALPHA],
      ...overrides,
    }),
  };
}

function importing(mode: CertificatesMode, error: string): AppState {
  return {
    ...initialState(),
    screen: {
      kind: 'certificates',
      entries: [],
      cursor: { selected: 0, top: 0 },
      mode,
      error,
    },
  };
}

function assigning(error: string | null, notice: string | null): AppState {
  const mode: AssignCertificateMode = {
    kind: 'assign-certificate',
    slug: 'checkout',
    hasAssignment: true,
    focus: 'origins',
    notice,
    certificates: [ALPHA],
    certificateIndex: 1,
    origins: emptyField('https://a.test'),
  };
  return {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: [validEntry('checkout', 'Checkout')],
      cursor: { selected: 0, top: 0 },
      mode,
      error,
      certificateNotice: null,
      timing: RECORDED_TIMING,
    },
  };
}

const SOURCE_MODE: CertificatesMode = {
  kind: 'import-source',
  path: emptyField('/tmp/id.p12'),
  password: emptyField(''),
  focus: 'password',
};

describe('src/tui/render/fit-body.ts through the import form at 40x10', () => {
  it('shows a wrapped password error', () => {
    const text = flat(
      frame(
        importing(SOURCE_MODE, 'The password does not open this certificate.'),
      ),
    );
    expect(text).toContain('certificate.');
  });

  it('shows the recovery instruction of a long vault error', () => {
    const text = flat(frame(importing(SOURCE_MODE, KEY_MISSING)));
    expect(text).toContain('import the certificates again.');
  });

  it('shows the recovery instruction at 80x10 as well', () => {
    const text = flat(
      frame(importing(SOURCE_MODE, KEY_MISSING), { columns: 80, rows: 10 }),
    );
    expect(text).toContain('import the certificates again.');
  });

  it('cuts an error taller than the body with a marker and keeps the field', () => {
    const shown = frame(importing(SOURCE_MODE, LONG_DENIED));
    expect(flat(shown)).toContain('✖ Permission denied reading');
    expect(shown.split('\n')[1]).toContain('▌');
    expect(isCutInside(shown)).toBe(true);
  });

  it('shows a long error of the label step', () => {
    const mode: CertificatesMode = {
      kind: 'import-label',
      token: PENDING_IMPORT.token,
      preview: PENDING_IMPORT.preview,
      label: emptyField('ANA'),
    };
    const text = flat(frame(importing(mode, KEY_MISSING)));
    expect(text).toContain('import the certificates again.');
  });
});

describe('src/tui/render/screens/new-recording-screen.ts at 40x10', () => {
  it('cuts an error taller than the body with a marker and keeps the field', () => {
    const shown = frame(newRecording({ focus: 'url', error: LONG_DENIED }));
    expect(flat(shown)).toContain('✖ Permission denied reading');
    expect(shown.split('\n')[1]).toContain('▌');
    expect(isCutInside(shown)).toBe(true);
  });

  it('shows a one-line error and the focused name field', () => {
    const text = frame(
      newRecording({ focus: 'name', name: emptyField('Shop'), error: 'Boom.' }),
    );
    expect(text).toContain('Shop');
    expect(text).toContain('Boom.');
  });

  it('shows the origins error with a certificate and the origins field', () => {
    const text = frame(
      newRecording({
        focus: 'origins',
        certificateIndex: 1,
        origins: emptyField('https://typed.test'),
        error: ORIGINS_ERROR,
      }),
    );
    expect(text).toContain('https://typed.test');
    expect(flat(text)).toContain('https://portal.example.test).');
  });

  it('shows the three-line DEBUG refusal and the focused URL field', () => {
    const text = frame(
      newRecording({
        focus: 'url',
        startUrl: emptyField('https://typed.test'),
        error: DEBUG_REFUSAL,
      }),
    );
    expect(text).toContain('https://typed.test');
    expect(flat(text)).toContain('start browser-recorder again.');
  });
});

describe('src/tui/render/screens/new-recording-screen.ts with a certificate at 40x10', () => {
  it('shows the whole certificate DEBUG refusal and the focused field', () => {
    const text = frame(
      newRecording({
        focus: 'url',
        startUrl: emptyField('https://typed.test'),
        certificateIndex: 1,
        error: LONGEST_DEBUG_REFUSAL,
      }),
    );
    expect(text).toContain('https://typed.test');
    expect(flat(text)).toContain(LONGEST_DEBUG_REFUSAL.replaceAll('\n', ' '));
  });
});

describe('src/tui/render/screens/library-screen.ts certificate picker at 40x10', () => {
  it('keeps the focused origins field and the wrapped error', () => {
    const text = frame(
      assigning(
        ORIGINS_ERROR,
        'The assigned certificate is no longer in the vault.',
      ),
    );
    expect(text).toContain('https://a.test');
    expect(flat(text)).toContain('https://portal.example.test).');
  });

  it('keeps the origins field with only a notice', () => {
    const text = frame(assigning(null, 'The assigned certificate is gone.'));
    expect(text).toContain('https://a.test');
  });
});
