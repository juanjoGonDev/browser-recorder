import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { Style } from '../ansi.ts';
import { cellWidth } from '../layout.ts';
import type { RenderContext } from '../screen-view.ts';
import { wrapText } from '../wrap-text.ts';

const MARK = '✖';
const CONTINUATION_INDENT = '  ';

/**
 * An error too long for the status line, wrapped to the screen width. Empty
 * when `message` fits in `room` cells, so the caller keeps it inline.
 */
export function wrappedErrorLines(
  message: string | null,
  room: number,
  context: RenderContext,
): string[] {
  if (message === null) return [];
  const text = sanitize(message);
  if (cellWidth(`${MARK} ${text}`) <= room) return [];
  const { style, width } = context;
  return wrapText(text, width - CONTINUATION_INDENT.length).map(
    (line, index) =>
      index === 0
        ? `${style.danger(MARK)} ${style.danger(line)}`
        : `${CONTINUATION_INDENT}${style.danger(line)}`,
  );
}

/**
 * An error always wrapped (never kept inline) and indented by `indent` cells;
 * the wrap leaves room for the indent so no line is clipped.
 */
export function indentedErrorLines(
  message: string | null,
  indent: number,
  context: RenderContext,
): string[] {
  const narrowed = { ...context, width: context.width - indent };
  return wrappedErrorLines(message, 0, narrowed).map(
    (line) => `${' '.repeat(indent)}${line}`,
  );
}

/** An error on one line, led by its mark; the caller makes sure it fits. */
export function inlineErrorText(message: string, style: Style): string {
  return `${style.danger(MARK)} ${style.danger(sanitize(message))}`;
}
