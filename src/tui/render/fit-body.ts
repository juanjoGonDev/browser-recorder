import { stripAnsi } from './layout.ts';

/** Rank of a block that is never dropped: the focused field and the error. */
export const REQUIRED = Number.POSITIVE_INFINITY;
/** Rank of a blank spacer line: always the first thing to go. */
export const SPACER = 0;

/** Consecutive lines that stay or go together; a higher rank outlives a lower one. */
export interface BodyBlock {
  readonly lines: readonly string[];
  readonly rank: number;
}

interface Entry {
  readonly text: string;
  readonly rank: number;
  readonly order: number;
}

function isBlank(text: string): boolean {
  return stripAnsi(text).trim() === '';
}

function entriesOf(blocks: readonly BodyBlock[]): Entry[] {
  return blocks
    .flatMap((block) =>
      block.lines.map((text) => ({
        text,
        rank: isBlank(text) ? SPACER : block.rank,
      })),
    )
    .map((entry, order) => ({ ...entry, order }));
}

/** Lowest rank first, and the later of two equal ranks first. */
function dropOrder(a: Entry, b: Entry): number {
  return a.rank - b.rank || b.order - a.order;
}

/**
 * The block lines that fit `height` rows. Blank spacers go first, then the
 * lowest-ranked lines, latest first; required lines are never dropped, so a
 * form at the minimum size keeps its focused field and its error.
 */
export function fitBody(
  blocks: readonly BodyBlock[],
  height: number,
): string[] {
  const entries = entriesOf(blocks);
  const excess = Math.max(0, entries.length - height);
  const droppable = entries
    .filter((entry) => entry.rank !== REQUIRED)
    .sort(dropOrder)
    .slice(0, excess);
  const dropped = new Set(droppable.map((entry) => entry.order));
  return entries
    .filter((entry) => !dropped.has(entry.order))
    .map((entry) => entry.text);
}
