import { sanitize } from '../../shared/domain/terminal-text.ts';
import { cellWidth, clip, takeEnd } from './layout.ts';
import type { RenderContext } from './screen-view.ts';
import { wrapText } from './wrap-text.ts';

const MARK = '!';
const CONTINUATION_INDENT = '  ';

/** Enough for "expires in 365 days." and the end of most instructions. */
const KEPT_END_CELLS = 24;
const ELLIPSIS = '…';

/**
 * A caution wider than the screen loses its middle, not its end: the days left
 * and the instruction come last, the label that is cut comes in the middle.
 */
function cutMiddle(text: string, width: number): string {
  if (cellWidth(text) <= width) return text;
  const endCells = Math.min(KEPT_END_CELLS, Math.floor(width / 2));
  const end = takeEnd(text, endCells);
  const head = clip(text, width - cellWidth(end) - 1).replace(/…$/u, '');
  return `${head}${ELLIPSIS}${end}`;
}

/** One visible line per caution; the text may come from the file system. */
export function warningLines(
  warnings: readonly string[],
  context: RenderContext,
): string[] {
  return warnings.map((warning) =>
    context.style.warning(
      cutMiddle(`${MARK} ${sanitize(warning)}`, context.width),
    ),
  );
}

/** The cells a wrapped caution's text may use on each row. */
export function warningRoom(context: RenderContext): number {
  return context.width - CONTINUATION_INDENT.length;
}

/** One caution wrapped to the screen width, continuation lines indented. */
export function wrappedWarningLines(
  message: string,
  context: RenderContext,
): string[] {
  return wrapText(sanitize(message), warningRoom(context)).map((line, index) =>
    context.style.warning(
      index === 0 ? `${MARK} ${line}` : `${CONTINUATION_INDENT}${line}`,
    ),
  );
}
