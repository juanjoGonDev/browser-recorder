import type { TextField } from '../domain/app-state.ts';
import type { Style } from './ansi.ts';
import { withCursor } from './field-view.ts';
import { cellWidth, padEnd } from './layout.ts';

const LABEL = 'Rename: ';
const ELLIPSIS = '…';
/** The cursor takes a cell of its own after the last character. */
const CURSOR_CELLS = 1;
const MARKER_CELLS = 1;

export interface RenameRowSpec {
  readonly field: TextField;
  /** Styled status text shown at the end of the row when there is room. */
  readonly position: string;
  readonly width: number;
}

interface Window {
  readonly text: string;
  /** Cursor index inside `text`. */
  readonly cursor: number;
}

function cellsOf(characters: readonly string[]): number {
  return cellWidth(characters.join(''));
}

/** The longest end of `characters` that fits `cells` cells. */
function endWithin(characters: readonly string[], cells: number): number {
  let start = characters.length;
  while (start > 0 && cellsOf(characters.slice(start - 1)) <= cells) start -= 1;
  return start;
}

/** The longest start of `characters` (from `from`) that fits `cells` cells. */
function startWithin(
  characters: readonly string[],
  from: number,
  cells: number,
): number {
  let end = from;
  while (
    end < characters.length &&
    cellsOf(characters.slice(from, end + 1)) <= cells
  ) {
    end += 1;
  }
  return end;
}

/**
 * The part of the value shown in `budget` cells, cursor cell included. The
 * end of the value stays visible, behind a leading `…`; when the cursor sits
 * left of that end, the window starts one character before the cursor and a
 * trailing `…` says that the end was cut.
 */
function windowOf(field: TextField, budget: number): Window {
  const characters = Array.from(field.value);
  const cursor = Array.from(field.value.slice(0, field.cursor)).length;
  if (cellsOf(characters) + CURSOR_CELLS <= budget) {
    return { text: field.value, cursor: field.cursor };
  }
  const room = budget - CURSOR_CELLS - MARKER_CELLS;
  const start = endWithin(characters, room);
  // A cursor on the first kept character would hide the one Backspace deletes.
  if (cursor > start) {
    const before = characters.slice(start, cursor).join('');
    const kept = characters.slice(start).join('');
    return {
      text: `${ELLIPSIS}${kept}`,
      cursor: ELLIPSIS.length + before.length,
    };
  }
  // One character before the cursor stays: it is the one Backspace deletes.
  const from = Math.max(cursor - 1, 0);
  const lead = from > 0 ? MARKER_CELLS : 0;
  const end = startWithin(characters, from, room - lead);
  const prefix = from > 0 ? ELLIPSIS : '';
  const before = characters.slice(from, cursor).join('');
  const kept = characters.slice(from, end).join('');
  return {
    text: `${prefix}${kept}${ELLIPSIS}`,
    cursor: prefix.length + before.length,
  };
}

/**
 * The `Rename: ` row. The edited end of the value and the cursor always stay
 * visible: the position gives way first, then the start of the value is cut.
 */
export function renameRow(spec: RenameRowSpec, style: Style): string {
  const { field, position, width } = spec;
  const room = width - cellWidth(LABEL);
  const beside = room - 1 - cellWidth(position);
  const isBeside = cellWidth(field.value) + CURSOR_CELLS <= beside;
  const view = windowOf(field, isBeside ? beside : room);
  const left = `${style.bold(LABEL)}${withCursor(view.text, view.cursor, style)}`;
  if (!isBeside) return left;
  return `${padEnd(left, width - cellWidth(position))}${position}`;
}
