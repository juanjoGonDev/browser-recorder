import { sanitize } from '../../shared/domain/terminal-text.ts';
import type { RenderContext } from './screen-view.ts';
import { wrapText } from './wrap-text.ts';

const MARK = '!';
const CONTINUATION_INDENT = '  ';

/** One visible line per caution; the text may come from the file system. */
export function warningLines(
  warnings: readonly string[],
  context: RenderContext,
): string[] {
  return warnings.map((warning) =>
    context.style.warning(`${MARK} ${sanitize(warning)}`),
  );
}

/** One caution wrapped to the screen width, continuation lines indented. */
export function wrappedWarningLines(
  message: string,
  context: RenderContext,
): string[] {
  const room = context.width - CONTINUATION_INDENT.length;
  return wrapText(sanitize(message), room).map((line, index) =>
    context.style.warning(
      index === 0 ? `${MARK} ${line}` : `${CONTINUATION_INDENT}${line}`,
    ),
  );
}
