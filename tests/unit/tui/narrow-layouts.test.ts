import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type {
  AppState,
  AssignCertificateMode,
  CertificatesMode,
  CertificatesScreen,
  LibraryScreen,
} from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import {
  PENDING_IMPORT,
  certificateView,
  validEntry,
} from '../../support/tui-fixtures.ts';

function frame(state: AppState, columns: number, rows: number): string {
  return renderApp(state, { columns, rows }, false).join('\n');
}

function library(): AppState {
  const screen: LibraryScreen = {
    kind: 'library',
    entries: [
      validEntry('checkout', 'Checkout', {
        certificate: {
          id: 'c',
          origins: ['https://a.test'],
          label: 'FNMT personal',
          status: 'valid',
          daysLeft: 300,
        },
      }),
    ],
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
    certificateNotice: null,
    timing: RECORDED_TIMING,
  };
  return { ...initialState(), screen };
}

function certificates(
  entries: CertificatesScreen['entries'],
  mode: CertificatesMode = { kind: 'browse' },
  error: string | null = null,
): AppState {
  const screen: CertificatesScreen = {
    kind: 'certificates',
    entries,
    cursor: { selected: 0, top: 0 },
    mode,
    error,
  };
  return { ...initialState(), screen };
}

describe('src/tui/render/screens/library-rows.ts at narrow widths', () => {
  it.each([[40], [46], [50], [56]])(
    'keeps a recording name readable at %i columns',
    (columns) => {
      expect(frame(library(), columns, 24)).toContain('Checkou');
    },
  );

  it('keeps the certificate label at 80 columns', () => {
    expect(frame(library(), 80, 24)).toContain('FNMT personal');
  });
});

describe('src/tui/render/screens/certificates-screen.ts at 80x24', () => {
  it('keeps the suffix of a duplicate label visible', () => {
    const entries = [
      certificateView('a', 'JUAN JOSE GARCIA LOPEZ (2)'),
      certificateView('b', 'JUAN JOSE GARCIA LOPEZ'),
    ];
    expect(frame(certificates(entries), 80, 24)).toContain('(2)');
  });

  it('shows a short label whole', () => {
    expect(
      frame(certificates([certificateView('a', 'Alpha')]), 80, 24),
    ).toContain('Alpha');
  });
});

describe('src/tui/render/screens/certificate-import-form.ts at the minimum size', () => {
  const wrongPassword = 'The password does not open this certificate.';

  it('shows the error of the source step', () => {
    const mode: CertificatesMode = {
      kind: 'import-source',
      path: emptyField('/tmp/id.p12'),
      password: emptyField(''),
      focus: 'password',
    };
    expect(frame(certificates([], mode, wrongPassword), 80, 10)).toContain(
      wrongPassword,
    );
  });

  it('shows the error of the label step', () => {
    const mode: CertificatesMode = {
      kind: 'import-label',
      token: PENDING_IMPORT.token,
      preview: PENDING_IMPORT.preview,
      label: emptyField('ANA'),
    };
    const taken = 'That label is already taken.';
    expect(frame(certificates([], mode, taken), 80, 10)).toContain(taken);
  });
});

describe('src/tui/render/screens/certificate-picker-lines.ts', () => {
  it('keeps the status and the position when the label is long', () => {
    const long = 'L'.repeat(60);
    const mode: AssignCertificateMode = {
      kind: 'assign-certificate',
      slug: 'checkout',
      hasAssignment: false,
      focus: 'certificate',
      notice: null,
      certificates: [
        certificateView('a', long, { status: 'expiring-soon', daysLeft: 5 }),
      ],
      certificateIndex: 1,
      origins: emptyField('https://a.test'),
    };
    const state = library();
    if (state.screen.kind !== 'library') throw new Error('not the library');
    const assigning = {
      ...state,
      screen: { ...state.screen, mode },
    } satisfies AppState;
    const text = frame(assigning, 80, 24);
    expect(text).toContain('expiring soon (5 days)');
    expect(text).toContain('2/2');
  });
});
