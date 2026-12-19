import { chooseForms, type BodyBlock } from '../../src/tui/render/fit-body.ts';

export type Random = () => number;

/** mulberry32: small, fast and the same on every machine for a seed. */
export function randomFrom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** The renderings of a block from its fullest lines to its smallest form. */
export function rungsOf(block: BodyBlock): (readonly string[])[] {
  const forms = (block.forms ?? []).map((form) => form.lines);
  return [block.lines, ...(block.compact ? [block.compact] : []), ...forms];
}

/**
 * The first block that could show more within the rows `fitBody` left free,
 * or null when none can: a dropped block whose smallest form fits, or a
 * shortened one whose next fuller form fits. Blank spacers never come back.
 */
export function wastedRowsBlock(
  blocks: readonly BodyBlock[],
  height: number,
): number | null {
  const levels = chooseForms(blocks, height);
  const rows = (index: number): number => {
    const level = levels[index] ?? null;
    if (level === null) return 0;
    return rungsOf(blocks[index])[level]?.length ?? 0;
  };
  const free =
    height - blocks.reduce((total, _, index) => total + rows(index), 0);
  const index = blocks.findIndex((block, at) => {
    const level = levels[at] ?? null;
    const rungs = rungsOf(block);
    const fuller = level === null ? rungs.at(-1) : rungs[level - 1];
    const isSpacer = block.lines.every((line) => line.trim() === '');
    return (
      fuller !== undefined && !isSpacer && fuller.length - rows(at) <= free
    );
  });
  return index < 0 ? null : index;
}
