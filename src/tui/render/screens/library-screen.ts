import type { LibraryMode, LibraryScreen } from '../../domain/app-state.ts';
import { visibleRange } from '../../domain/list-window.ts';
import { renderField } from '../field-view.ts';
import {
  REQUIRED,
  cuttableBlock,
  drawnTags,
  fitBody,
  type BodyBlock,
} from '../fit-body.ts';
import { formatTiming } from '../format.ts';
import { cellWidth, clip, spread } from '../layout.ts';
import {
  columnHeader,
  entryRow,
  planColumns,
  wantedCertificateWidth,
} from './library-rows.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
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
import { NOTICE_TAG, noticeBlock } from '../notice-fit.ts';
import { NOTE_RANK, UNFOCUSED_RANK } from './picker-layout.ts';
import { inlineErrorText, wrappedErrorLines } from './wrapped-error.ts';
import { emptyLibraryBlocks } from './library-empty-body.ts';

const RENAME_LABEL = 'Rename: ';
/**
 * What the next key acts on is required: the selected row in browse mode,
 * the rename field, the delete prompt and every picker field. The rest gives
 * way from the lowest rank: other rows, the notice origins, the column
 * header, the position, the selected row outside browse mode, a picker note,
 * the notice advice, and last the picker question naming the recording.
 */
const ROWS_RANK = 1;
const NOTICE_ORIGINS_RANK = 2;
const HEADER_RANK = 3;
const POSITION_RANK = 4;
const SELECTED_ROW_RANK = 5;
const PICKER_NOTE_RANK = 6;
const NOTICE_ADVICE_RANK = 7;
const PROMPT_RANK = 8;
const NOTICE_RANKS = {
  origins: NOTICE_ORIGINS_RANK,
  advice: NOTICE_ADVICE_RANK,
};
const DELETE_FRAME_CELLS = cellWidth('Delete ""? [y/N]');
/** Below this the delete prompt drops the position to keep more name. */
const MIN_DELETE_NAME_CELLS = 8;

function positionText(screen: LibraryScreen, context: RenderContext): string {
  return context.style.muted(
    `${formatTiming(screen.timing)} · ${String(screen.cursor.selected + 1)}/${String(screen.entries.length)}`,
  );
}

/**
 * Errors that do not fit beside the position are wrapped below the status
 * line. In every other mode the status line holds the question or the field,
 * so their errors always go below it.
 */
function longErrorOf(screen: LibraryScreen, context: RenderContext): string[] {
  const room =
    screen.mode.kind !== 'browse'
      ? 0
      : context.width - cellWidth(positionText(screen, context)) - 1;
  return wrappedErrorLines(screen.error, room, context);
}

/** Enter saves every picker field, so the Library requires each one. */
function libraryPickerRank(rank: number): number {
  if (rank === UNFOCUSED_RANK) return REQUIRED;
  return rank === NOTE_RANK ? PICKER_NOTE_RANK : rank;
}

function pickerBlocksOf(
  screen: LibraryScreen,
  context: RenderContext,
): BodyBlock[] {
  const { mode } = screen;
  const blocks =
    mode.kind === 'change-browser'
      ? changeBrowserBlocks(mode, context)
      : mode.kind === 'assign-certificate'
        ? certificateAssignBlocks(mode, context)
        : [];
  return blocks.map((block) => ({
    ...block,
    rank: libraryPickerRank(block.rank),
  }));
}

/** The delete question keeps its `[y/N]`; a long name is cut instead. */
function deleteLine(screen: LibraryScreen, context: RenderContext): string {
  const { style } = context;
  const name = selectedName(screen);
  const position = positionText(screen, context);
  const beside = context.width - cellWidth(position) - 1 - DELETE_FRAME_CELLS;
  const isBeside = beside >= Math.min(MIN_DELETE_NAME_CELLS, cellWidth(name));
  const room = isBeside ? beside : context.width - DELETE_FRAME_CELLS;
  const prompt = style.warning(
    style.bold(`Delete "${clip(name, Math.max(1, room))}"? [y/N]`),
  );
  return isBeside ? spread(prompt, position, context.width) : prompt;
}

function statusLine(
  screen: LibraryScreen,
  context: RenderContext,
  hasLongError: boolean,
): string {
  if (screen.mode.kind === 'confirm-delete') return deleteLine(screen, context);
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
  if (mode.kind === 'change-browser') {
    return changeBrowserPrompt(selectedName(screen), context);
  }
  if (mode.kind === 'assign-certificate') {
    return certificateAssignPrompt(selectedName(screen), context);
  }
  return screen.error === null ? '' : inlineErrorText(screen.error, style);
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

function listRowsFor(
  screen: LibraryScreen,
  context: RenderContext,
  rows: number,
): BodyBlock[] {
  const plan = planColumns(
    context.width,
    wantedCertificateWidth(screen.entries),
  );
  const range = visibleRange(screen.cursor, {
    count: screen.entries.length,
    rows,
  });
  const selectedRank =
    screen.mode.kind === 'browse' ? REQUIRED : SELECTED_ROW_RANK;
  return screen.entries.slice(range.start, range.end).map((entry, offset) => {
    const isSelected = range.start + offset === screen.cursor.selected;
    return {
      lines: [entryRow(entry, isSelected, { context, plan })],
      rank: isSelected ? selectedRank : ROWS_RANK,
    };
  });
}

function statusRank(screen: LibraryScreen, isErrorBelow: boolean): number {
  const { mode } = screen;
  if (mode.kind === 'rename' || mode.kind === 'confirm-delete') return REQUIRED;
  if (mode.kind !== 'browse') return PROMPT_RANK;
  return screen.error !== null && !isErrorBelow ? REQUIRED : POSITION_RANK;
}

/** Everything but the recording rows, in the order the body shows it. */
function fixedBlocks(screen: LibraryScreen, context: RenderContext) {
  const plan = planColumns(
    context.width,
    wantedCertificateWidth(screen.entries),
  );
  const errorLines = longErrorOf(screen, context);
  const isErrorBelow = screen.mode.kind === 'browse' && errorLines.length > 0;
  return [
    { lines: [columnHeader(plan, context)], rank: HEADER_RANK },
    {
      lines: [statusLine(screen, context, isErrorBelow)],
      rank: statusRank(screen, isErrorBelow),
    },
    cuttableBlock(errorLines, context.width),
    ...noticeBlock(screen.certificateNotice, context, NOTICE_RANKS),
    ...pickerBlocksOf(screen, context),
  ];
}

/**
 * The Library blocks with as many recording rows as the frame really has
 * left once the rest is fitted, so a shortened notice never hides a row the
 * frame could show and the window always holds the selected row.
 */
export function libraryBlocks(
  screen: LibraryScreen,
  context: RenderContext,
): BodyBlock[] {
  const fixed = fixedBlocks(screen, context);
  const selectedOnly = listRowsFor(screen, context, 1);
  const used = fitBody([...fixed, ...selectedOnly], context.height).length;
  const rows = 1 + Math.max(0, context.height - used);
  return [...fixed, ...listRowsFor(screen, context, rows)];
}

export function renderLibraryScreen(
  screen: LibraryScreen,
  context: RenderContext,
): ScreenView {
  const hints = hintsFor(screen.mode, context.isBrowserAvailable);
  const blocks =
    screen.entries.length === 0
      ? emptyLibraryBlocks(screen, context)
      : libraryBlocks(screen, context);
  return {
    title: 'Library',
    body: fitBody(blocks, context.height),
    hints,
    isNoticeDrawn: drawnTags(blocks, context.height).has(NOTICE_TAG),
  };
}
