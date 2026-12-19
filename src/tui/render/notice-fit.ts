import { sanitize } from '../../shared/domain/terminal-text.ts';
import { NOTICE_ADVICE } from '../domain/certificate-request-notice.ts';
import type { BlockForm, BodyBlock } from './fit-body.ts';
import { cellWidth, clip } from './layout.ts';
import type { RenderContext } from './screen-view.ts';
import { warningRoom, wrappedWarningLines } from './warning-lines.ts';
import { WRAP_START, rowsAt, wrapWord, type WrapPoint } from './wrap-text.ts';

const ELLIPSIS = '…';
const MARK = '!';
/** Tag of the notice block, for `drawnTags`. */
export const NOTICE_TAG = 'notice';
/** The smallest notice, longest wording first: the widest that fits wins. */
const ONE_LINE_NOTICES = [
  'A site asked for a client certificate: see Certificates.',
  'Certificate requested: see Certificates.',
  'Cert requested: see Certificates.',
];

/** Where the parts of the notice stand against the other blocks. */
export interface NoticeRanks {
  /** Rank at which the origins are shortened, then dropped. */
  readonly origins: number;
  /** Rank at which the advice shrinks to one line, then goes. */
  readonly advice: number;
}

function withOrigins(origins: string, length: number): string {
  const kept = Array.from(origins).slice(0, length).join('');
  return `${kept}${ELLIPSIS} ${NOTICE_ADVICE}`;
}

/**
 * The origins wrapped once, word by word, so the rows of any cut can be
 * counted by wrapping only the cut word and the advice after it.
 */
interface OriginsWrap {
  readonly characters: readonly string[];
  readonly words: readonly { readonly start: number; readonly end: number }[];
  /** Where the wrap stands after the first `index` words. */
  readonly points: readonly WrapPoint[];
  readonly room: number;
}

const ADVICE_WORDS = NOTICE_ADVICE.split(' ');

function wrapOrigins(origins: string, context: RenderContext): OriginsWrap {
  const characters = Array.from(sanitize(origins));
  const words: { start: number; end: number }[] = [];
  characters.forEach((character, index) => {
    const isSpace = /\s/u.test(character);
    const last = words.at(-1);
    if (isSpace) return;
    if (last?.end === index) last.end = index + 1;
    else words.push({ start: index, end: index + 1 });
  });
  const room = warningRoom(context);
  const points = [WRAP_START];
  for (const word of words) {
    const text = characters.slice(word.start, word.end).join('');
    points.push(wrapWord(points.at(-1) ?? WRAP_START, text, room));
  }
  return { characters, words, points, room };
}

/** The rows `withOrigins(origins, length)` wraps to. */
function rowsWith(wrap: OriginsWrap, length: number): number {
  const whole = wrap.words.filter((word) => word.end <= length).length;
  const next = wrap.words[whole];
  const isInside = next !== undefined && next.start < length;
  const isGlued = !isInside && wrap.words[whole - 1]?.end === length;
  const first = isGlued ? whole - 1 : whole;
  const cut = wrap.characters
    .slice(wrap.words[first]?.start ?? length, length)
    .join('');
  const tail = [isInside || isGlued ? `${cut}${ELLIPSIS}` : ELLIPSIS];
  const point = [...tail, ...ADVICE_WORDS].reduce(
    (at, word) => wrapWord(at, word, wrap.room),
    wrap.points[first] ?? WRAP_START,
  );
  return rowsAt(point);
}

/** The most origin characters that still wrap into `rows`; -1 when none. */
function longestFitting(wrap: OriginsWrap, rows: number): number {
  let low = 0;
  let high = wrap.characters.length;
  let best = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (rowsWith(wrap, middle) <= rows) {
      best = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return best;
}

/**
 * The origins cut to each smaller row count, the whole advice kept, down to
 * the advice alone. A form taller than the body could never be shown.
 */
function shortenedForms(
  origins: string,
  fullRows: number,
  context: RenderContext,
): string[][] {
  const forms: string[][] = [];
  const wrap = wrapOrigins(origins, context);
  let rows = Math.min(fullRows - 1, context.height);
  while (rows > 0) {
    const length = longestFitting(wrap, rows);
    if (length < 0) break;
    const lines = wrappedWarningLines(withOrigins(origins, length), context);
    forms.push(lines);
    rows = lines.length - 1;
  }
  return forms;
}

function oneLineNotice(context: RenderContext): string {
  const fitting = ONE_LINE_NOTICES.find(
    (text) => cellWidth(`${MARK} ${text}`) <= context.width,
  );
  const text = fitting ?? ONE_LINE_NOTICES.at(-1) ?? '';
  return context.style.warning(clip(`${MARK} ${text}`, context.width));
}

/** Keeps only forms shorter than every fuller one before them. */
function shrinking(forms: readonly BlockForm[], fullRows: number) {
  let rows = fullRows;
  return forms.filter((form) => {
    const isShorter = form.lines.length < rows;
    rows = Math.min(rows, form.lines.length);
    return isShorter;
  });
}

/**
 * The certificate notice as one block whose forms `fitBody` chooses from the
 * rows really left: the whole notice; its origins cut with `…` and the whole
 * advice; the advice alone; one line that still points to Certificates. The
 * origins give way at `ranks.origins`, the advice at `ranks.advice`.
 */
export function noticeBlock(
  message: string | null,
  context: RenderContext,
  ranks: NoticeRanks,
): BodyBlock[] {
  if (message === null) return [];
  const full = wrappedWarningLines(message, context);
  const suffix = ` ${NOTICE_ADVICE}`;
  const shortened = message.endsWith(suffix)
    ? shortenedForms(message.slice(0, -suffix.length), full.length, context)
    : [];
  const forms = [
    ...shortened.map((lines) => ({ lines, rank: ranks.origins })),
    { lines: [oneLineNotice(context)], rank: ranks.advice },
  ];
  return [
    {
      lines: full,
      rank: ranks.advice,
      forms: shrinking(forms, full.length),
      tag: NOTICE_TAG,
    },
  ];
}
