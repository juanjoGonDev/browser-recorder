import { describe, expect, it } from 'vitest';

import {
  describeVaultFailure,
  type MessageContext,
} from '../../../src/composition/certificate-messages.ts';
import { createRelaunchNotice } from '../../../src/composition/relaunch-tui.ts';
import type { VaultFailureDetail } from '../../../src/certificate-vault/domain/vault-errors.ts';
import type {
  AppState,
  CertificatesMode,
  FormFocus,
  ImportSourceMode,
} from '../../../src/tui/domain/app-state.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import {
  BROWSER_VIEWS,
  certificateView,
  newRecordingScreen,
} from '../../support/tui-fixtures.ts';

const MAC_HOME = '/Users/juanjogonzalez';
const MAC: MessageContext = {
  platform: 'darwin',
  homeFolder: MAC_HOME,
  vaultFolder: `${MAC_HOME}/Library/Application Support/browser-recorder/certificates`,
  label: 'FNMT personal',
  recording: 'checkout',
  expiredOn: '2026-11-30',
};
const WINDOWS: MessageContext = {
  platform: 'win32',
  homeFolder: 'C:\\Users\\ana',
  vaultFolder:
    'C:\\Users\\ana\\AppData\\Roaming\\browser-recorder\\certificates',
  label: 'FNMT personal',
};
const LINUX: MessageContext = {
  platform: 'linux',
  homeFolder: '/home/ana',
  vaultFolder: '/home/ana/.local/share/browser-recorder/certificates',
  label: 'FNMT personal',
};
const LONG_LABEL = 'Representante legal de la sociedad mercantil Ejemplo SL';
const UNBROKEN_LABEL =
  'RepresentanteLegalDeLaSociedadMercantilEjemploSLUnipersonal1'.slice(0, 60);
const TYPED_PATH = '/Users/juanjogonzalez/Documents/certificates/2026/fnmt.p12';

function relaunchNotice(): string {
  const notice = createRelaunchNotice();
  notice.rememberSpawnFailure();
  return notice.noticeFor('legacy-provider-unavailable') ?? '';
}

interface Case {
  readonly name: string;
  readonly failure: VaultFailureDetail;
  readonly context: MessageContext;
}

const LEGACY = { kind: 'legacy-provider-unavailable' } as const;
const CASES: readonly Case[] = [
  { name: 'legacy', failure: LEGACY, context: MAC },
  {
    name: 'legacy with a long label',
    failure: LEGACY,
    context: { ...MAC, label: LONG_LABEL },
  },
  {
    name: 'legacy with a 60-character label without spaces',
    failure: LEGACY,
    context: { ...MAC, label: UNBROKEN_LABEL },
  },
  {
    name: 'legacy with the relaunch notice',
    failure: LEGACY,
    context: { ...MAC, relaunchNotice: relaunchNotice() },
  },
  { name: 'key-missing mac', failure: { kind: 'key-missing' }, context: MAC },
  {
    name: 'vault-unreadable mac',
    failure: { kind: 'vault-unreadable' },
    context: MAC,
  },
  {
    name: 'key-missing windows',
    failure: { kind: 'key-missing' },
    context: WINDOWS,
  },
  {
    name: 'vault-unreadable linux',
    failure: { kind: 'vault-unreadable' },
    context: LINUX,
  },
  {
    name: 'certificate-expired',
    failure: { kind: 'certificate-expired' },
    context: MAC,
  },
  {
    name: 'file-denied',
    failure: { kind: 'file-denied' },
    context: { ...MAC, typedPath: TYPED_PATH },
  },
  {
    name: 'debug-logging-enabled',
    failure: { kind: 'debug-logging-enabled' },
    context: MAC,
  },
];

const MINIMUM_SIZE = { columns: 40, rows: 10 };
const SIZES = [MINIMUM_SIZE, { columns: 80, rows: 10 }];
const NEW_FOCUSES: readonly FormFocus[] = [
  'name',
  'url',
  'browser',
  'certificate',
  'origins',
];
const ALPHA = certificateView('a', 'Alpha');

function squash(text: string): string {
  return text
    .replaceAll(/[│╭╮╰╯─]/gu, '')
    .replaceAll(/\s+/gu, '')
    .replaceAll(/\u001b\[[0-9;]*m/gu, '');
}

function show(state: AppState, size: { columns: number; rows: number }) {
  return squash(renderApp(state, size, false).join('\n'));
}

function newRecording(focus: FormFocus, error: string): AppState {
  return {
    ...initialState(),
    screen: newRecordingScreen({
      browsers: BROWSER_VIEWS,
      certificates: [ALPHA],
      certificateIndex: 1,
      name: emptyField('Shop'),
      startUrl: emptyField('https://typed.test'),
      origins: emptyField('https://typed.test'),
      focus,
      error,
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

function sourceMode(focus: ImportSourceMode['focus']): CertificatesMode {
  return {
    kind: 'import-source',
    path: emptyField('/Users/juanjogonzalez/Documents/certificates/fnmt.p12'),
    password: emptyField('secret'),
    focus,
  };
}

describe('src/tui/render/screens/new-recording-screen.ts with real vault errors', () => {
  const matrix = CASES.flatMap((entry) =>
    SIZES.flatMap((size) =>
      NEW_FOCUSES.map((focus) => ({ entry, size, focus })),
    ),
  );
  it.each(matrix)(
    '$entry.name shows whole at $size.columns x $size.rows with focus $focus',
    ({ entry, size, focus }) => {
      const message = describeVaultFailure(entry.failure, entry.context);
      expect(show(newRecording(focus, message), size)).toContain(
        squash(message),
      );
    },
  );
});

describe('src/tui/render/screens/certificate-import-form.ts with real vault errors', () => {
  const matrix = CASES.flatMap((entry) =>
    SIZES.flatMap((size) =>
      (['path', 'password'] as const).map((focus) => ({ entry, size, focus })),
    ),
  );
  it.each(matrix)(
    '$entry.name shows whole at $size.columns x $size.rows with focus $focus',
    ({ entry, size, focus }) => {
      const message = describeVaultFailure(entry.failure, entry.context);
      expect(show(importing(sourceMode(focus), message), size)).toContain(
        squash(message),
      );
    },
  );
});

describe('src/tui/render/fit-body.ts with whole blocks at 40x10', () => {
  it('shows no Name label without its field on the new recording form', () => {
    const message = describeVaultFailure({ kind: 'certificate-expired' }, MAC);
    const lines = renderApp(newRecording('url', message), MINIMUM_SIZE, false);
    const hasName = lines.some((line) => /\bName\b/u.test(line));
    const hasShop = lines.some((line) => line.includes('Shop'));
    expect(hasName).toBe(hasShop);
  });

  it('shows no Password label without its field on the import form', () => {
    const message = describeVaultFailure(
      { kind: 'file-denied' },
      { ...MAC, typedPath: TYPED_PATH },
    );
    const lines = renderApp(
      importing(sourceMode('path'), message),
      MINIMUM_SIZE,
      false,
    );
    const hasLabel = lines.some((line) => /Password/u.test(line));
    const hasMask = lines.some((line) => line.includes('••'));
    expect(hasLabel).toBe(hasMask);
  });
});
