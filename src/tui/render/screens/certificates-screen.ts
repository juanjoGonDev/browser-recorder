import type {
  CertificatesMode,
  CertificatesScreen,
} from '../../domain/app-state.ts';
import type { CertificateView } from '../../domain/app-views.ts';
import { visibleRange } from '../../domain/list-window.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { Style } from '../ansi.ts';
import {
  describeCertificateStatus,
  formatExpiry,
  hideIdentifier,
} from '../certificate-status-label.ts';
import {
  REQUIRED,
  SPACER,
  cuttableBlock,
  fitBody,
  type BodyBlock,
} from '../fit-body.ts';
import { fitLabel } from '../fit-label.ts';
import { renderField } from '../field-view.ts';
import { cellWidth, clip, padEnd, spread } from '../layout.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import { listRowsOf } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { wrapText } from '../wrap-text.ts';
import { renderImportForm } from './certificate-import-form.ts';
import { indentedErrorLines, wrappedErrorLines } from './wrapped-error.ts';

const MARKER_WIDTH = 2;
const EXPIRY_WIDTH = 10;
const STATUS_WIDTH = 24;
const COMMON_NAME_WIDTH = 20;
const MIN_WIDTH_FOR_COMMON_NAME = 70;
const MIN_WIDTH_FOR_EXPIRY = 50;
const RENAME_LABEL = 'Rename: ';
const PROMPT_INDENT = 2;
const DELETE_FRAME_CELLS = cellWidth('Delete ""?');
/**
 * The error and what the next key acts on are required: the selected row in
 * browse mode, the rename field, the delete prompt. The rest gives way in
 * this order; outside browse mode the selected row goes last.
 */
const ROWS_RANK = 1;
const TITLE_RANK = 2;
const HEADER_RANK = 2;
const PRESS_RANK = 3;
const POSITION_RANK = 3;
const SELECTED_RANK = 4;

interface Columns {
  readonly label: number;
  readonly hasCommonName: boolean;
  readonly hasExpiry: boolean;
}

function planColumns(width: number): Columns {
  const hasCommonName = width >= MIN_WIDTH_FOR_COMMON_NAME;
  const hasExpiry = width >= MIN_WIDTH_FOR_EXPIRY;
  const fixed =
    MARKER_WIDTH +
    STATUS_WIDTH +
    1 +
    (hasExpiry ? EXPIRY_WIDTH + 1 : 0) +
    (hasCommonName ? COMMON_NAME_WIDTH + 1 : 0);
  return { label: Math.max(1, width - fixed), hasCommonName, hasExpiry };
}

interface RowText {
  readonly label: string;
  readonly commonName: string;
  readonly expiry: string;
  readonly status: string;
}

function cells(text: RowText, plan: Columns): string {
  return [
    padEnd(fitLabel(text.label, plan.label), plan.label),
    ...(plan.hasCommonName ? [padEnd(text.commonName, COMMON_NAME_WIDTH)] : []),
    ...(plan.hasExpiry ? [padEnd(text.expiry, EXPIRY_WIDTH)] : []),
    padEnd(text.status, STATUS_WIDTH),
  ].join(' ');
}

function entryRow(
  entry: CertificateView,
  isSelected: boolean,
  context: RenderContext,
): string {
  const text = cells(
    {
      label: sanitize(entry.label),
      commonName: sanitize(hideIdentifier(entry.commonName)),
      expiry: formatExpiry(entry.validTo),
      status: describeCertificateStatus(entry.status, entry.daysLeft),
    },
    planColumns(context.width),
  );
  const line = padEnd(`${isSelected ? '❯ ' : '  '}${text}`, context.width);
  return isSelected ? context.style.inverse(line) : line;
}

function columnHeader(context: RenderContext): string {
  const text = cells(
    { label: 'Label', commonName: 'Name', expiry: 'Expires', status: 'Status' },
    planColumns(context.width),
  );
  return context.style.muted(padEnd(`  ${text}`, context.width));
}

function usageText(count: number): string {
  if (count === 0) return '';
  const who =
    count === 1 ? '1 recording uses it' : `${String(count)} recordings use it`;
  return ` ${who}; their replays fail until another certificate is assigned.`;
}

function deleteLines(
  mode: Extract<CertificatesMode, { kind: 'confirm-delete' }>,
  context: RenderContext,
): string[] {
  const { style } = context;
  const room = context.width - PROMPT_INDENT;
  // The label is cut by display width so the question starts on one row and
  // its `[y/N]` is never pushed out of the body, as in the Library.
  const label = clip(
    sanitize(mode.label),
    Math.max(1, room - DELETE_FRAME_CELLS),
  );
  const text = `Delete "${label}"?${usageText(mode.assignedCount)} [y/N]`;
  return wrapText(text, room).map(
    (line) => `${' '.repeat(PROMPT_INDENT)}${style.warning(style.bold(line))}`,
  );
}

function positionText(screen: CertificatesScreen, style: Style): string {
  return style.muted(
    `${String(screen.cursor.selected + 1)}/${String(screen.entries.length)}`,
  );
}

function renamePrompt(
  mode: Extract<CertificatesMode, { kind: 'rename' }>,
  context: RenderContext,
): string {
  const field = renderField(
    {
      field: mode.field,
      width: context.width - RENAME_LABEL.length,
      isFocused: true,
      placeholder: '',
    },
    context.style,
  );
  return `${context.style.bold(RENAME_LABEL)}${field}`;
}

function hintsFor(mode: CertificatesMode): KeyHint[] {
  if (mode.kind === 'rename') {
    return [
      { key: 'enter', label: 'save' },
      { key: 'esc', label: 'cancel' },
    ];
  }
  if (mode.kind === 'confirm-delete') {
    return [
      { key: 'y', label: 'delete' },
      { key: 'n', label: 'keep' },
    ];
  }
  return [
    { key: '↑↓', label: 'move' },
    { key: 'i', label: 'import' },
    { key: 'r', label: 'rename' },
    { key: 'd', label: 'delete' },
    { key: 'esc', label: 'back' },
  ];
}

function emptyBody(
  screen: CertificatesScreen,
  context: RenderContext,
): string[] {
  const { style } = context;
  const error = indentedErrorLines(screen.error, 2, context);
  const hasFailed = error.length > 0;
  return fitBody(
    [
      { lines: [''], rank: SPACER },
      {
        lines: hasFailed ? [] : [`  ${style.bold('No certificates yet.')}`],
        rank: TITLE_RANK,
      },
      {
        lines: [`  Press ${style.accent('i')} to import a .p12 or .pfx file.`],
        rank: PRESS_RANK,
      },
      { lines: hasFailed ? [''] : [], rank: SPACER },
      cuttableBlock(error, context.width),
    ],
    context.height,
  );
}

function rowBlocks(
  screen: CertificatesScreen,
  context: RenderContext,
  blockHeight: number,
): BodyBlock[] {
  const range = visibleRange(screen.cursor, {
    count: screen.entries.length,
    rows: Math.max(1, listRowsOf(context) - blockHeight),
  });
  const selectedRank = screen.mode.kind === 'browse' ? REQUIRED : SELECTED_RANK;
  return screen.entries.slice(range.start, range.end).map((entry, offset) => {
    const isSelected = range.start + offset === screen.cursor.selected;
    return {
      lines: [entryRow(entry, isSelected, context)],
      rank: isSelected ? selectedRank : ROWS_RANK,
    };
  });
}

function listBody(
  screen: CertificatesScreen,
  context: RenderContext,
): string[] {
  const { mode } = screen;
  const prompt = mode.kind === 'rename' ? renamePrompt(mode, context) : '';
  const question =
    mode.kind === 'confirm-delete' ? deleteLines(mode, context) : [];
  const error = wrappedErrorLines(screen.error, 0, context);
  const position = spread(
    prompt,
    positionText(screen, context.style),
    context.width,
  );
  return fitBody(
    [
      { lines: [columnHeader(context)], rank: HEADER_RANK },
      {
        lines: [position],
        rank: mode.kind === 'rename' ? REQUIRED : POSITION_RANK,
      },
      { lines: question, rank: REQUIRED },
      cuttableBlock(error, context.width),
      ...rowBlocks(screen, context, question.length + error.length),
    ],
    context.height,
  );
}

function listView(
  screen: CertificatesScreen,
  context: RenderContext,
): ScreenView {
  const hints = hintsFor(screen.mode);
  const body =
    screen.entries.length === 0
      ? emptyBody(screen, context)
      : listBody(screen, context);
  return { title: 'Certificates', body, hints };
}

export function renderCertificatesScreen(
  screen: CertificatesScreen,
  context: RenderContext,
): ScreenView {
  const { mode } = screen;
  if (mode.kind === 'import-source' || mode.kind === 'import-label') {
    return renderImportForm({ ...screen, mode }, context);
  }
  return listView(screen, context);
}
