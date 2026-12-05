import type { LibraryMode, LibraryScreen } from '../../domain/app-state.ts';
import { BROWSER_REQUIRED_REASON } from '../../domain/browser-required.ts';
import { visibleRange } from '../../domain/list-window.ts';
import type { Style } from '../ansi.ts';
import { renderField } from '../field-view.ts';
import { REQUIRED, fitBody, type BodyBlock } from '../fit-body.ts';
import { formatTiming } from '../format.ts';
import { cellWidth, spread } from '../layout.ts';
import { columnHeader, entryRow, planColumns } from './library-rows.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import { listRowsOf } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import {
  CHANGE_BROWSER_HINTS,
  changeBrowserBlocks,
  changeBrowserPrompt,
} from './library-browser-change.ts';
import {
  CERTIFICATE_ASSIGN_HINTS,
  certificateAssignBlocks,
  certificateAssignPrompt,
} from './library-certificate-assign.ts';
import { fitNotice } from '../notice-fit.ts';
import { wrappedErrorLines } from './wrapped-error.ts';

const RENAME_LABEL = 'Rename: ';
const ROWS_RANK = 1;
const HEADER_RANK = 3;
const STATUS_RANK = 4;
const NOTICE_RANK = 5;
/** Column header, status line and one recording row stay beside a notice. */
const KEPT_ROWS = 3;

function positionText(screen: LibraryScreen, context: RenderContext): string {
  return context.style.muted(
    `${formatTiming(screen.timing)} · ${String(screen.cursor.selected + 1)}/${String(screen.entries.length)}`,
  );
}

/**
 * Errors that do not fit beside the position are wrapped below the status
 * line. While a browser is being picked the status line holds the question,
 * so its errors always go below it.
 */
function longErrorOf(screen: LibraryScreen, context: RenderContext): string[] {
  const { mode } = screen;
  if (mode.kind === 'rename' || mode.kind === 'confirm-delete') return [];
  const room =
    mode.kind !== 'browse'
      ? 0
      : context.width - cellWidth(positionText(screen, context)) - 1;
  return wrappedErrorLines(screen.error, room, context);
}

function noticeLinesOf(
  screen: LibraryScreen,
  context: RenderContext,
  rows = Number.POSITIVE_INFINITY,
): string[] {
  return screen.certificateNotice === null
    ? []
    : fitNotice(screen.certificateNotice, rows, context);
}

function pickerBlocksOf(
  screen: LibraryScreen,
  context: RenderContext,
): BodyBlock[] {
  if (screen.mode.kind === 'change-browser') {
    return changeBrowserBlocks(screen.mode, context);
  }
  return screen.mode.kind === 'assign-certificate'
    ? certificateAssignBlocks(screen.mode, context)
    : [];
}

function statusLine(
  screen: LibraryScreen,
  context: RenderContext,
  hasLongError: boolean,
): string {
  const prompt = hasLongError ? '' : promptOf(screen.mode, screen, context);
  return spread(prompt, positionText(screen, context), context.width);
}

function selectedName(screen: LibraryScreen): string {
  const entry = screen.entries[screen.cursor.selected];
  if (entry === undefined) return '';
  return sanitize(entry.kind === 'valid' ? entry.name : entry.slug);
}

function promptOf(
  mode: LibraryMode,
  screen: LibraryScreen,
  context: RenderContext,
): string {
  const { style } = context;
  if (mode.kind === 'rename') {
    const field = renderField(
      {
        field: mode.field,
        width: context.width - RENAME_LABEL.length,
        isFocused: true,
        placeholder: '',
      },
      style,
    );
    return `${style.bold(RENAME_LABEL)}${field}`;
  }
  if (mode.kind === 'confirm-delete') {
    return style.warning(style.bold(`Delete "${selectedName(screen)}"? [y/N]`));
  }
  if (mode.kind === 'change-browser') {
    return changeBrowserPrompt(selectedName(screen), context);
  }
  if (mode.kind === 'assign-certificate') {
    return certificateAssignPrompt(selectedName(screen), context);
  }
  return screen.error === null ? '' : errorText(screen.error, style);
}

function errorText(message: string, style: Style): string {
  return `${style.danger('✖')} ${style.danger(sanitize(message))}`;
}

function hintsFor(mode: LibraryMode, isBrowserAvailable: boolean): KeyHint[] {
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
  if (mode.kind === 'change-browser') return [...CHANGE_BROWSER_HINTS];
  if (mode.kind === 'assign-certificate') return [...CERTIFICATE_ASSIGN_HINTS];
  return [
    { key: '↑↓', label: 'move' },
    ...(isBrowserAvailable
      ? [
          { key: 'enter', label: 'play' },
          { key: 'h', label: 'mode' },
        ]
      : []),
    { key: 't', label: 'steps' },
    { key: 'r', label: 'name' },
    { key: 'b', label: 'browser' },
    { key: 'c', label: 'cert' },
    { key: 'd', label: 'del' },
    ...(isBrowserAvailable ? [{ key: 'n', label: 'new' }] : []),
    { key: 'esc', label: 'back' },
  ];
}

function emptyBody(screen: LibraryScreen, context: RenderContext): string[] {
  const { style } = context;
  const create = context.isBrowserAvailable
    ? [`  Press ${style.accent('n')} to create your first recording.`]
    : [`  ${style.muted(BROWSER_REQUIRED_REASON)}`];
  const lines = ['', `  ${style.bold('No recordings yet.')}`, ...create];
  const withError =
    screen.error === null
      ? lines
      : [...lines, '', `  ${errorText(screen.error, style)}`];
  return [...withError, ...noticeLinesOf(screen, context)];
}

function hasCertificate(screen: LibraryScreen): boolean {
  return screen.entries.some(
    (entry) => entry.kind === 'valid' && entry.certificate !== undefined,
  );
}

function heightOf(blocks: readonly BodyBlock[]): number {
  return blocks.reduce((total, block) => total + block.lines.length, 0);
}

function listRowsFor(
  screen: LibraryScreen,
  context: RenderContext,
  blockHeight: number,
): string[] {
  const plan = planColumns(context.width, hasCertificate(screen));
  const range = visibleRange(screen.cursor, {
    count: screen.entries.length,
    rows: Math.max(1, listRowsOf(context) - blockHeight),
  });
  return screen.entries.slice(range.start, range.end).map((entry, offset) =>
    entryRow(entry, range.start + offset === screen.cursor.selected, {
      context,
      plan,
    }),
  );
}

function libraryBody(screen: LibraryScreen, context: RenderContext): string[] {
  const plan = planColumns(context.width, hasCertificate(screen));
  const errorLines = longErrorOf(screen, context);
  const noticeLines = noticeLinesOf(
    screen,
    context,
    context.height - KEPT_ROWS - errorLines.length,
  );
  const blocks: BodyBlock[] = [
    { lines: errorLines, rank: REQUIRED },
    { lines: noticeLines, rank: NOTICE_RANK },
    ...pickerBlocksOf(screen, context),
  ];
  const isErrorBelow = screen.mode.kind === 'browse' && errorLines.length > 0;
  const status = statusLine(screen, context, isErrorBelow);
  return fitBody(
    [
      { lines: [columnHeader(plan, context)], rank: HEADER_RANK },
      { lines: [status], rank: STATUS_RANK },
      ...blocks,
      ...listRowsFor(screen, context, heightOf(blocks)).map((row) => ({
        lines: [row],
        rank: ROWS_RANK,
      })),
    ],
    context.height,
  );
}

export function renderLibraryScreen(
  screen: LibraryScreen,
  context: RenderContext,
): ScreenView {
  const hints = hintsFor(screen.mode, context.isBrowserAvailable);
  const body =
    screen.entries.length === 0
      ? emptyBody(screen, context)
      : libraryBody(screen, context);
  return { title: 'Library', body, hints };
}
