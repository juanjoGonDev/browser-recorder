import { NOTICE_ADVICE } from '../domain/certificate-request-notice.ts';
import { clip } from './layout.ts';
import type { RenderContext } from './screen-view.ts';
import { wrappedWarningLines } from './warning-lines.ts';

const ELLIPSIS = '…';

function withOrigins(origins: string, length: number): string {
  const kept = Array.from(origins).slice(0, length).join('');
  return `${kept}${ELLIPSIS} ${NOTICE_ADVICE}`;
}

/** The most origin characters that still wrap into `rows`; -1 when none. */
function longestFitting(
  origins: string,
  rows: number,
  context: RenderContext,
): number {
  let low = 0;
  let high = Array.from(origins).length;
  let best = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const lines = wrappedWarningLines(withOrigins(origins, middle), context);
    if (lines.length <= rows) {
      best = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return best;
}

function clipRows(lines: readonly string[], rows: number, width: number) {
  const kept = lines.slice(0, rows);
  const last = kept.length - 1;
  return kept.map((line, index) =>
    index === last ? clip(`${line}${ELLIPSIS}`, width) : line,
  );
}

/**
 * The notice in at most `rows` rows. When it is too long the origins are cut
 * first, because the advice is what the user has to act on. The advice is never
 * cut: when it needs more than `rows`, the notice keeps its whole advice and
 * the caller decides what else gives way. A message that does not end with the
 * advice is clipped to `rows` instead.
 */
export function fitNotice(
  message: string,
  rows: number,
  context: RenderContext,
): string[] {
  if (rows <= 0) return [];
  const full = wrappedWarningLines(message, context);
  if (full.length <= rows) return full;
  const suffix = ` ${NOTICE_ADVICE}`;
  if (!message.endsWith(suffix)) return clipRows(full, rows, context.width);
  const origins = message.slice(0, message.length - suffix.length);
  const length = Math.max(0, longestFitting(origins, rows, context));
  return wrappedWarningLines(withOrigins(origins, length), context);
}
