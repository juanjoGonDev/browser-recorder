import { describe, expect, it } from 'vitest';

import { describeVaultFailure } from '../../../src/composition/certificate-messages.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type {
  AssignCertificateMode,
  CertificatesMode,
  CertificatesScreen,
  ChangeBrowserMode,
  LibraryMode,
  LibraryScreen,
  TextField,
} from '../../../src/tui/domain/app-state.ts';
import type { LibraryEntryView } from '../../../src/tui/domain/app-views.ts';
import { BROWSER_REQUIRED_REASON } from '../../../src/tui/domain/browser-required.ts';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { createStyle } from '../../../src/tui/render/ansi.ts';
import { fitBody } from '../../../src/tui/render/fit-body.ts';
import { stripAnsi } from '../../../src/tui/render/layout.ts';
import type { RenderContext } from '../../../src/tui/render/screen-view.ts';
import { renderCertificatesScreen } from '../../../src/tui/render/screens/certificates-screen.ts';
import { emptyLibraryBlocks } from '../../../src/tui/render/screens/library-empty-body.ts';
import {
  libraryBlocks,
  renderLibraryScreen,
} from '../../../src/tui/render/screens/library-screen.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import {
  randomFrom,
  wastedRowsBlock,
  type Random,
} from '../../support/fit-body-checks.ts';
import {
  BROWSER_VIEWS,
  certificateView,
  validEntry,
} from '../../support/tui-fixtures.ts';

/** Fixed, so a failure always comes back with the same frames. */
const SEED = 20_261_205;
const LIBRARY_CASES = 2000;
const CERTIFICATES_CASES = 800;
const MIN_COLUMNS = 40;
const MAX_COLUMNS = 200;
const MIN_ROWS = 10;
const MAX_ROWS = 40;
/** Border columns and the border rows plus the status bar. */
const BORDER_COLUMNS = 4;
const CHROME_ROWS = 3;
const MAX_ERROR_ROWS = 9;
const MAX_ORIGINS = 12;
const REPORTED_FAILURES = 4;

function between(random: Random, low: number, high: number): number {
  return low + Math.floor(random() * (high - low + 1));
}

function pick<T>(random: Random, options: readonly T[]): T {
  const choice = options[between(random, 0, options.length - 1)];
  if (choice === undefined) throw new Error('no options');
  return choice;
}

function contextOf(random: Random): RenderContext {
  return {
    width: between(random, MIN_COLUMNS, MAX_COLUMNS) - BORDER_COLUMNS,
    height: between(random, MIN_ROWS, MAX_ROWS) - CHROME_ROWS,
    style: createStyle(false),
    nowMs: 0,
    linuxHint: null,
    isBrowserAvailable: random() < 0.9,
    detectedBrowsers: [],
  };
}

const HOME = '/Users/ana';
const KEY_MISSING = describeVaultFailure(
  { kind: 'key-missing' },
  {
    platform: 'darwin',
    homeFolder: HOME,
    vaultFolder: `${HOME}/Library/Application Support/browser-recorder/certificates`,
  },
);
const PROSE =
  'the recording folder could not be renamed because another process keeps it open so close it and try again';
const PATH_SEGMENTS = [
  '.nvm',
  'versions',
  'node',
  'v22.19.0',
  'lib',
  'node_modules',
  'browser-recorder',
  'recordings',
  'presentacion-del-modelo-303',
];

/** Words or one unbroken path, long enough to wrap to about `rows` rows. */
function errorOf(random: Random, rows: number, width: number): string {
  if (random() < 0.15) return KEY_MISSING;
  const wanted = rows * (width - BORDER_COLUMNS) - between(random, 0, 8);
  const isPath = random() < 0.4;
  let text = isPath ? "EPERM: operation not permitted, rename '" : '';
  while (text.length < wanted) {
    text += isPath ? `/${pick(random, PATH_SEGMENTS)}` : `${PROSE} `;
  }
  return isPath ? `${text.slice(0, wanted)}'` : text.slice(0, wanted).trim();
}

function maybeError(random: Random, width: number): string | null {
  if (random() < 0.3) return null;
  return errorOf(random, between(random, 1, MAX_ERROR_ROWS), width);
}

const ORIGIN_SHAPES = [
  (index: number) => `https://s${String(index)}.test`,
  (index: number) => `https://portal-${String(index)}.sede.example.gob.es`,
  (index: number) => `https://www${String(index)}.agenciatributaria.gob.es`,
  (index: number) =>
    `https://portal-${String(index)}.sede.ministerio-de-hacienda.example.gob.es`,
];

function noticeOf(random: Random): string | null {
  const count = between(random, 0, MAX_ORIGINS);
  const shape = pick(random, ORIGIN_SHAPES);
  return certificateRequestNotice(
    Array.from({ length: count }, (_, index) => shape(index)),
  );
}

const LONG_NAME =
  'Presentación del modelo 303 de IVA trimestral para la sociedad Ejemplo SL 2026';
/** 59 double-width characters: valid (at most 60) and 118 cells wide. */
const DOUBLE_WIDTH_LABEL =
  '請求書の自動化テスト・月次締め処理の確認用の証明書です。法人代表者用の電子証明書、二〇二六年度版、更新済みです。追加分';
const DELETE_LABELS = ['FNMT personal', LONG_NAME, DOUBLE_WIDTH_LABEL];
const CERTIFICATES = [
  certificateView('a', 'FNMT personal', {
    status: 'expiring-soon',
    daysLeft: 5,
  }),
  certificateView('b', 'JUAN JOSE GARCIA LOPEZ - PERSONAL (2)'),
];

function entriesOf(random: Random, count: number): LibraryEntryView[] {
  const hasCertificate = random() < 0.5;
  return Array.from({ length: count }, (_, index) =>
    validEntry(
      `rec-${String(index)}`,
      index % 3 === 0 ? LONG_NAME : `Recording ${String(index)}`,
      hasCertificate
        ? {
            certificate: {
              id: 'b',
              origins: ['https://a.test'],
              label: 'JUAN JOSE GARCIA LOPEZ - PERSONAL (2)',
              status: 'expired',
              daysLeft: 0,
            },
          }
        : {},
    ),
  );
}

function changeBrowser(random: Random): ChangeBrowserMode {
  return {
    kind: 'change-browser',
    slug: 'rec-0',
    current: BRAVE_CHOICE,
    focus: pick(random, ['browser', 'profile'] as const),
    browsers: BROWSER_VIEWS,
    browserIndex: 0,
    profileIndex: between(random, 0, 2),
  };
}

function assignCertificate(random: Random): AssignCertificateMode {
  return {
    kind: 'assign-certificate',
    slug: 'rec-0',
    hasAssignment: true,
    focus: pick(random, ['certificate', 'origins'] as const),
    notice:
      random() < 0.5
        ? 'The assigned certificate is no longer in the vault.'
        : null,
    certificates: CERTIFICATES,
    certificateIndex: between(random, 0, CERTIFICATES.length),
    origins: emptyField('https://a.test https://b.test'),
  };
}

/** A value with its cursor at the end in half of the frames, else inside it. */
function renameField(random: Random, values: readonly string[]): TextField {
  const value = pick(random, values);
  if (random() < 0.5) return emptyField(value);
  return { value, cursor: between(random, 0, Array.from(value).length) };
}

function libraryModeOf(random: Random): LibraryMode {
  const kind = pick(random, [
    'browse',
    'browse',
    'rename',
    'confirm-delete',
    'change-browser',
    'assign-certificate',
  ] as const);
  if (kind === 'browse' || kind === 'confirm-delete') return { kind };
  if (kind === 'rename') {
    return {
      kind,
      field: renameField(random, [
        'Checkout',
        'Checkout AEAT',
        LONG_NAME,
        DOUBLE_WIDTH_LABEL,
      ]),
    };
  }
  return kind === 'change-browser'
    ? changeBrowser(random)
    : assignCertificate(random);
}

interface LibraryCase {
  readonly tag: string;
  readonly context: RenderContext;
  readonly screen: LibraryScreen;
  readonly body: readonly string[];
}

function libraryCase(random: Random, index: number): LibraryCase {
  const context = contextOf(random);
  const count = random() < 0.2 ? 0 : pick(random, [1, 2, 3, 5, 12, 40]);
  const selected = between(random, 0, Math.max(0, count - 1));
  const error = maybeError(random, context.width);
  const screen: LibraryScreen = {
    kind: 'library',
    entries: entriesOf(random, count),
    cursor: { selected, top: between(random, 0, selected) },
    mode: count === 0 ? { kind: 'browse' } : libraryModeOf(random),
    error,
    certificateNotice: noticeOf(random),
    isListingFailed: count === 0 && error !== null && random() < 0.4,
    timing: RECORDED_TIMING,
  };
  const tag = `#${String(index)} ${screen.mode.kind} ${String(context.width + BORDER_COLUMNS)}x${String(context.height + CHROME_ROWS)} entries=${String(count)}`;
  const body = renderLibraryScreen(screen, context).body.map(stripAnsi);
  return { tag, context, screen, body };
}

interface CertificatesCase {
  readonly tag: string;
  readonly context: RenderContext;
  readonly screen: CertificatesScreen;
  readonly body: readonly string[];
}

function certificatesModeOf(random: Random): CertificatesMode {
  const kind = pick(random, ['browse', 'rename', 'confirm-delete'] as const);
  if (kind === 'browse') return { kind };
  if (kind === 'rename') {
    return {
      kind,
      id: 'a',
      field: emptyField(
        pick(random, ['Representante legal', LONG_NAME, DOUBLE_WIDTH_LABEL]),
      ),
    };
  }
  return {
    kind,
    id: 'a',
    label: pick(random, DELETE_LABELS),
    assignedCount: between(random, 0, 3),
  };
}

function certificatesCase(random: Random, index: number): CertificatesCase {
  const context = contextOf(random);
  const count = random() < 0.2 ? 0 : between(random, 1, 12);
  const selected = between(random, 0, Math.max(0, count - 1));
  const screen: CertificatesScreen = {
    kind: 'certificates',
    entries: Array.from({ length: count }, (_, entry) =>
      certificateView(`c${String(entry)}`, `Certificate ${String(entry)}`),
    ),
    cursor: { selected, top: between(random, 0, selected) },
    mode: count === 0 ? { kind: 'browse' } : certificatesModeOf(random),
    error: maybeError(random, context.width),
  };
  const tag = `#${String(index)} certificates ${screen.mode.kind} ${String(context.width + BORDER_COLUMNS)}x${String(context.height + CHROME_ROWS)} entries=${String(count)}`;
  const body = renderCertificatesScreen(screen, context).body.map(stripAnsi);
  return { tag, context, screen, body };
}

function sample<T>(
  count: number,
  build: (random: Random, index: number) => T,
): T[] {
  const random = randomFrom(SEED);
  return Array.from({ length: count }, (_, index) => build(random, index));
}

const LIBRARY = sample(LIBRARY_CASES, libraryCase);
const CERTIFICATES_SCREENS = sample(CERTIFICATES_CASES, certificatesCase);

const withoutSpaces = (text: string): string => text.replace(/\s+/gu, '');
const startsWith = (body: readonly string[], prefix: string): boolean =>
  body.some((line) => line.startsWith(prefix));

/** The lines that identify what Enter or the mode's key acts on. */
function libraryTargets(screen: LibraryScreen): string[] {
  const { mode } = screen;
  if (screen.entries.length === 0) return [];
  if (mode.kind === 'browse') return ['❯ '];
  if (mode.kind === 'rename') return ['Rename: '];
  if (mode.kind === 'confirm-delete') return ['Delete "'];
  if (mode.kind === 'change-browser') return ['  Browser ', '  Profile '];
  return mode.certificateIndex === 0
    ? ['  Certificate ']
    : ['  Certificate ', '  Origins '];
}

function certificatesTargets(screen: CertificatesScreen): string[] {
  if (screen.entries.length === 0) return [];
  if (screen.mode.kind === 'rename') return ['Rename: '];
  return screen.mode.kind === 'confirm-delete' ? ['  Delete'] : ['❯ '];
}

function missingTargets(
  body: readonly string[],
  targets: readonly string[],
): string[] {
  return targets.filter((target) => !startsWith(body, target));
}

const RENAME_TAIL_CELLS = 4;

/** The edited end and the cursor of a rename field, when the mode is one. */
function renameEndLost(
  body: readonly string[],
  mode: { readonly kind: string; readonly field?: TextField },
): boolean {
  if (mode.kind !== 'rename' || mode.field === undefined) return false;
  const { value, cursor } = mode.field;
  const isAtEnd = cursor >= value.length;
  // At the end the edited tail must show; inside, the character Backspace
  // deletes must show right before the cursor.
  const shown = isAtEnd
    ? Array.from(value).slice(-RENAME_TAIL_CELLS).join('')
    : Array.from(value.slice(0, cursor)).slice(-1).join('');
  return !body.some((line) => line.includes(`${shown}▏`));
}

function hasWholePrompt(body: readonly string[]): boolean {
  return withoutSpaces(body.join(' ')).includes('[y/N]');
}

interface ShownError {
  readonly rows: number;
  readonly isCut: boolean;
}

/** The error rows from its mark to its end or to a cut marker; null: lost. */
function shownError(body: readonly string[], error: string): ShownError | null {
  const start = body.findIndex((line) => line.includes('✖'));
  const wanted = withoutSpaces(error);
  let shown = '';
  for (
    let row = Math.max(0, start);
    start >= 0 && row < body.length;
    row += 1
  ) {
    shown += withoutSpaces((body[row] ?? '').replace('✖', ''));
    const rows = row - start + 1;
    if (shown.startsWith(wanted)) return { rows, isCut: false };
    if (shown.endsWith('…')) {
      const kept = shown.slice(0, -1);
      return kept !== '' && wanted.startsWith(kept)
        ? { rows, isCut: true }
        : null;
    }
  }
  return null;
}

function errorViolation(
  body: readonly string[],
  error: string | null,
): string | null {
  if (error === null || shownError(body, error) !== null) return null;
  return 'error neither whole nor cut with a marker after its first row';
}

function emptyHint(context: RenderContext): string {
  return context.isBrowserAvailable
    ? '  Press n to create'
    : `  ${BROWSER_REQUIRED_REASON}`;
}

interface EmptyShown {
  readonly errorRows: number;
  readonly hasMessage: boolean;
  readonly hasHint: boolean;
}

function emptyViolation(shown: EmptyShown, item: LibraryCase): string | null {
  const { screen, context } = item;
  if (screen.isListingFailed === true) {
    return shown.hasMessage || shown.hasHint
      ? 'failed listing claims the library is empty'
      : null;
  }
  if (shown.errorRows + 1 <= context.height && !shown.hasMessage)
    return 'empty state message lost';
  return shown.errorRows + 2 <= context.height && !shown.hasHint
    ? 'new recording hint lost'
    : null;
}

function emptyLibraryViolation(item: LibraryCase): string | null {
  const { body, screen, context } = item;
  if (screen.entries.length > 0) return null;
  const error =
    screen.error === null
      ? { rows: 0, isCut: false }
      : shownError(body, screen.error);
  if (error === null || error.isCut) return null;
  return emptyViolation(
    {
      errorRows: error.rows,
      hasMessage: startsWith(body, '  No recordings'),
      hasHint: startsWith(body, emptyHint(context)),
    },
    item,
  );
}

function blocksOf(item: LibraryCase) {
  const { screen, context } = item;
  return screen.entries.length === 0
    ? emptyLibraryBlocks(screen, context)
    : libraryBlocks(screen, context);
}

/** A recording row starts with its marker and a sample name, cut or not. */
const ROW_STARTS = ['❯ ', '  Rec', '  Pre'];

/** A recording row left out while the body still has a free row. */
function hiddenRow(item: LibraryCase): boolean {
  const { screen, context, body } = item;
  if (body.length >= context.height) return false;
  const rows = body.filter((line) =>
    ROW_STARTS.some((start) => line.startsWith(start)),
  );
  return rows.length < screen.entries.length;
}

function wasteViolation(item: LibraryCase): string | null {
  const blocks = blocksOf(item);
  const fitted = fitBody(blocks, item.context.height).map(stripAnsi);
  if (fitted.join('\n') !== item.body.join('\n'))
    return 'body is not its blocks';
  const wasted = wastedRowsBlock(blocks, item.context.height);
  if (wasted !== null) return `block ${String(wasted)} could show more`;
  return hiddenRow(item) ? 'recording row hidden beside a free row' : null;
}

/** A certificate row: its marker, then a sample label, cut or not. */
const CERTIFICATE_ROW = /^[❯ ] Cert/u;

/** Certificates rows or error rows left out while the body has a free row. */
function certificatesWaste(item: CertificatesCase): string | null {
  const { body, screen, context } = item;
  if (body.length >= context.height) return null;
  const error = screen.error === null ? null : shownError(body, screen.error);
  if (error?.isCut === true) return 'error cut beside a free row';
  const rows = body.filter((line) => CERTIFICATE_ROW.test(line));
  return rows.length < screen.entries.length
    ? 'certificate row hidden beside a free row'
    : null;
}

/** How many frames break each rule, then a few of them to reproduce. */
function report(failures: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const failure of failures) {
    const rule = failure.slice(failure.indexOf(': ') + 2);
    counts.set(rule, (counts.get(rule) ?? 0) + 1);
  }
  const summary = [...counts].map(
    ([rule, count]) => `${rule} x${String(count)}`,
  );
  return [
    `${String(failures.length)} frames break it: ${summary.join('; ')}`,
    ...failures.slice(0, REPORTED_FAILURES),
  ].join('\n');
}

function collect<T extends { readonly tag: string }>(
  cases: readonly T[],
  check: (item: T) => string | null,
): string[] {
  return cases.flatMap((item) => {
    const violation = check(item);
    return violation === null ? [] : [`${item.tag}: ${violation}`];
  });
}

describe('src/tui/render/fit-body.ts invariants on real screens', () => {
  it('keeps the target of every Library action visible', () => {
    const failures = collect(LIBRARY, ({ body, screen }) => {
      const missing = missingTargets(body, libraryTargets(screen));
      if (missing.length > 0) return `target lost: ${missing.join(', ')}`;
      if (screen.entries.length > 0 && renameEndLost(body, screen.mode)) {
        return 'rename end or cursor lost';
      }
      return screen.mode.kind === 'confirm-delete' && !hasWholePrompt(body)
        ? 'delete prompt lost [y/N]'
        : null;
    });
    expect(failures.length, report(failures)).toBe(0);
  });

  it('keeps the target of every Certificates action visible', () => {
    const failures = collect(CERTIFICATES_SCREENS, ({ body, screen }) => {
      const missing = missingTargets(body, certificatesTargets(screen));
      if (missing.length > 0) return `target lost: ${missing.join(', ')}`;
      if (renameEndLost(body, screen.mode)) return 'rename end or cursor lost';
      return screen.mode.kind === 'confirm-delete' && !hasWholePrompt(body)
        ? 'delete prompt lost [y/N]'
        : null;
    });
    expect(failures.length, report(failures)).toBe(0);
  });

  it('never lets the required blocks overflow the body', () => {
    const failures = collect(
      [...LIBRARY, ...CERTIFICATES_SCREENS],
      ({ body, context }) =>
        body.length > context.height
          ? `${String(body.length)} rows in a ${String(context.height)}-row body`
          : null,
    );
    expect(failures.length, report(failures)).toBe(0);
  });

  it('shows an error whole, or its first rows with a visible cut marker', () => {
    const failures = collect(
      [...LIBRARY, ...CERTIFICATES_SCREENS],
      ({ body, screen }) => errorViolation(body, screen.error),
    );
    expect(failures.length, report(failures)).toBe(0);
  });

  it('keeps the empty Library message and its hint whenever they fit', () => {
    const failures = collect(LIBRARY, emptyLibraryViolation);
    expect(failures.length, report(failures)).toBe(0);
  });

  it('never leaves a row free that dropped or shortened content could use', () => {
    const failures = collect(LIBRARY, wasteViolation);
    expect(failures.length, report(failures)).toBe(0);
  });

  it('never leaves a Certificates row free while a row or the error is cut', () => {
    const failures = collect(CERTIFICATES_SCREENS, certificatesWaste);
    expect(failures.length, report(failures)).toBe(0);
  });
});
