import { sanitize } from '../../shared/domain/terminal-text.ts';
import { cellWidth } from './layout.ts';
import type { RenderContext } from './screen-view.ts';
import { wrapText } from './wrap-text.ts';

const LABEL = 'Run log: ';
const ELLIPSIS = '…';
const SEPARATORS = /[\\/]/u;

/** The end of `path` that fits `room`, cut at a folder boundary when it can. */
function tailOf(path: string, room: number): string {
  const segments = path.split(SEPARATORS);
  let tail = '';
  for (const segment of segments.reverse()) {
    const candidate = tail === '' ? segment : `${segment}/${tail}`;
    if (cellWidth(`${ELLIPSIS}/${candidate}`) > room) break;
    tail = candidate;
  }
  if (tail !== '') return `${ELLIPSIS}/${tail}`;
  const characters = Array.from(path);
  const kept = characters.slice(Math.max(0, characters.length - (room - 1)));
  return `${ELLIPSIS}${kept.join('')}`;
}

/**
 * The run-log path wrapped whole, or, when `rows` cannot hold it, one line with
 * the start of the path replaced by an ellipsis: the end names the run folder.
 * No rows, no line.
 */
export function runLogLines(
  directory: string,
  rows: number,
  context: RenderContext,
): string[] {
  if (rows <= 0) return [];
  const path = sanitize(directory);
  const whole = wrapText(`${LABEL}${path}`, context.width);
  const lines =
    whole.length <= rows
      ? whole
      : [`${LABEL}${tailOf(path, context.width - cellWidth(LABEL))}`];
  return lines.map((line) => context.style.muted(line));
}
