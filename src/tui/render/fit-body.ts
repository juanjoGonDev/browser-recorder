import { stripAnsi } from './layout.ts';

/** Rank of a block that is never dropped: the focused field and the error. */
export const REQUIRED = Number.POSITIVE_INFINITY;
/** Rank of a blank spacer line: always the first thing to go. */
export const SPACER = 0;

/**
 * Consecutive lines that stay or go together. A lower rank is dropped before a
 * higher one, but a dropped block that fits again is put back (see `fitBody`).
 * `compact` is the block without its label: a required block uses it only when
 * the frame is still too short once every droppable block is gone.
 */
export interface BodyBlock {
  readonly lines: readonly string[];
  readonly rank: number;
  readonly compact?: readonly string[];
}

interface Entry extends BodyBlock {
  readonly order: number;
}

function isBlank(text: string): boolean {
  return stripAnsi(text).trim() === '';
}

function entriesOf(blocks: readonly BodyBlock[]): Entry[] {
  return blocks.map((block, order) => ({
    ...block,
    rank:
      block.lines.length > 0 && block.lines.every(isBlank)
        ? SPACER
        : block.rank,
    order,
  }));
}

/** Lowest rank first, and the later of two equal ranks first. */
function dropOrder(a: Entry, b: Entry): number {
  return a.rank - b.rank || b.order - a.order;
}

const rowsOf = (entries: readonly Entry[]): number =>
  entries.reduce((total, entry) => total + entry.lines.length, 0);

/** Puts back, highest rank first, the dropped blocks that fit the room left. */
function restoreFitting(
  dropped: readonly Entry[],
  kept: Set<Entry>,
  room: number,
): void {
  let left = room;
  for (const entry of [...dropped].reverse()) {
    if (entry.rank === SPACER || entry.lines.length > left) continue;
    kept.add(entry);
    left -= entry.lines.length;
  }
}

function dropUntilFits(entries: readonly Entry[], height: number): Entry[] {
  const kept = new Set(entries);
  let rows = rowsOf(entries);
  const dropped: Entry[] = [];
  const droppable = entries
    .filter((entry) => entry.rank !== REQUIRED)
    .sort(dropOrder);
  for (const entry of droppable) {
    if (rows <= height) break;
    kept.delete(entry);
    dropped.push(entry);
    rows -= entry.lines.length;
  }
  restoreFitting(dropped, kept, height - rows);
  return entries.filter((entry) => kept.has(entry));
}

function compactUntilFits(entries: readonly Entry[], height: number): Entry[] {
  let rows = rowsOf(entries);
  const swapped = new Map<Entry, Entry>();
  for (const entry of [...entries].reverse()) {
    if (rows <= height || entry.compact === undefined) continue;
    rows -= entry.lines.length - entry.compact.length;
    swapped.set(entry, { ...entry, lines: entry.compact });
  }
  return entries.map((entry) => swapped.get(entry) ?? entry);
}

/**
 * The block lines that fit `height` rows. Blank spacers go first, then the
 * lowest-ranked blocks whole, latest first, so a label never outlives its
 * field. A block dropped on the way is put back, highest rank first, when a
 * taller block leaves room for it, so one big block never empties the body.
 * Required blocks are never dropped; the ones that offer a compact form switch
 * to it, latest first, only when that is the last way to keep an error.
 */
export function fitBody(
  blocks: readonly BodyBlock[],
  height: number,
): string[] {
  const entries = dropUntilFits(entriesOf(blocks), height);
  return compactUntilFits(entries, height).flatMap((entry) => entry.lines);
}
