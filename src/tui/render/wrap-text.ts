import { cellWidth } from './layout.ts';

interface Piece {
  readonly text: string;
  readonly width: number;
}

/** Where a greedy wrap stands: the rows already closed and the open line. */
export interface WrapPoint {
  readonly rows: number;
  readonly used: number;
  readonly isOpen: boolean;
}

export const WRAP_START: WrapPoint = { rows: 0, used: 0, isOpen: false };

/** Cuts a word wider than `width` into pieces that each fit. */
function splitWord(word: string, width: number): Piece[] {
  const pieces: Piece[] = [];
  let text = '';
  let used = 0;
  for (const character of Array.from(word)) {
    const characterWidth = cellWidth(character);
    if (text !== '' && used + characterWidth > width) {
      pieces.push({ text, width: used });
      text = '';
      used = 0;
    }
    text += character;
    used += characterWidth;
  }
  return text === '' ? pieces : [...pieces, { text, width: used }];
}

function piecesOf(word: string, width: number): Piece[] {
  const wordWidth = cellWidth(word);
  return wordWidth > width
    ? splitWord(word, width)
    : [{ text: word, width: wordWidth }];
}

/** The one wrapping rule: a piece joins the open line or starts a row. */
function place(point: WrapPoint, piece: Piece, width: number): WrapPoint {
  const wanted = point.isOpen ? point.used + 1 + piece.width : piece.width;
  return wanted <= width
    ? { rows: point.rows, used: wanted, isOpen: true }
    : { rows: point.rows + 1, used: piece.width, isOpen: true };
}

/** The point after one more word, wrapped exactly as `wrapText` does. */
export function wrapWord(
  point: WrapPoint,
  word: string,
  width: number,
): WrapPoint {
  return piecesOf(word, width).reduce(
    (at, piece) => place(at, piece, width),
    point,
  );
}

/** How many rows the wrap has once the open line is closed. */
export function rowsAt(point: WrapPoint): number {
  return point.rows + (point.isOpen ? 1 : 0);
}

/**
 * Word wrap by terminal cells for plain text (style it afterwards). Blank text
 * yields no lines; a word wider than the width is split. Each word is
 * measured once, so a long text wraps in linear time.
 */
export function wrapText(text: string, width: number): string[] {
  if (width <= 0) return [];
  const lines: string[] = [];
  let line = '';
  let point = WRAP_START;
  for (const word of text.split(/\s+/).filter((part) => part !== '')) {
    for (const piece of piecesOf(word, width)) {
      const next = place(point, piece, width);
      if (next.rows > point.rows) {
        lines.push(line);
        line = piece.text;
      } else {
        line = line === '' ? piece.text : `${line} ${piece.text}`;
      }
      point = next;
    }
  }
  return line === '' ? lines : [...lines, line];
}
