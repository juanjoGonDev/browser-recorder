import { sanitize } from '../../shared/domain/terminal-text.ts';
import { clip } from './layout.ts';
import { wrapText } from './wrap-text.ts';

/** The failure never takes more rows than this, whatever the engine printed. */
const MAX_FAILURE_ROWS = 3;
/** Longest URL shown whole; the tail of a block message follows the URL. */
const MAX_URL_CELLS = 40;
const ELLIPSIS = '…';
const URL_PATTERN = /https?:\/\/\S+/gu;

/** A very long URL would push the vendor's support ID out of the rows. */
function shortenUrls(text: string): string {
  return text.replace(URL_PATTERN, (url) =>
    url.length > MAX_URL_CELLS
      ? `${url.slice(0, MAX_URL_CELLS - 1)}${ELLIPSIS}`
      : url,
  );
}

function firstLine(message: string): string {
  return message.split(/\r?\n/u).find((line) => line.trim() !== '') ?? '';
}

/**
 * The failure as plain rows: only the first line of the message (engine errors
 * continue with a call log), long URLs shortened, at most `MAX_FAILURE_ROWS`
 * rows, the last one ending with an ellipsis when something was cut.
 */
export function failureLines(message: string, width: number): string[] {
  const text = shortenUrls(sanitize(firstLine(message)));
  const rows = wrapText(`✖ ${text}`, width);
  if (rows.length <= MAX_FAILURE_ROWS) return rows;
  const kept = rows.slice(0, MAX_FAILURE_ROWS);
  kept[MAX_FAILURE_ROWS - 1] = clip(
    `${kept[MAX_FAILURE_ROWS - 1]}${ELLIPSIS}`,
    width,
  );
  return kept;
}
