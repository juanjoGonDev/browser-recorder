import { clip, stripAnsi } from './layout.ts';

/** Rank of a block that is never dropped: the target of a key and the error. */
export const REQUIRED = Number.POSITIVE_INFINITY;
/** Rank of a blank spacer line: always the first thing to go. */
export const SPACER = 0;
/** A required field loses its label before any required text is cut. */
const LABEL_FORM_RANK = 1;
const CUT_FORM_RANK = 2;
/** A target's one-row form is taken before any error is cut. */
export const TARGET_CUT_RANK = LABEL_FORM_RANK;
const CUT_MARKER = '…';

/** A smaller rendering of a block, taken when its rank gives way. */
export interface BlockForm {
  readonly lines: readonly string[];
  readonly rank: number;
}

/**
 * Consecutive lines that stay or go together. A lower rank gives way before a
 * higher one, and anything given up that fits again is put back (see
 * `chooseForms`). `forms` are smaller renderings, fullest first: the block
 * steps down to a form at that form's rank, and a droppable block is dropped
 * at its own rank only after its smallest form. A required block never goes;
 * its forms (the label-less `compact` first, then cuts) are used only when the
 * required blocks alone are taller than the body.
 */
export interface BodyBlock {
  readonly lines: readonly string[];
  readonly rank: number;
  readonly compact?: readonly string[];
  readonly forms?: readonly BlockForm[];
  /** Names the block so a caller can ask whether a frame kept it. */
  readonly tag?: string;
}

interface Ladder {
  /** The fullest lines, then each form, then nothing for a droppable block. */
  readonly rungs: readonly (readonly string[])[];
  /** The rank at which each rung gives way to the next one. */
  readonly ranks: readonly number[];
  readonly isRequired: boolean;
  readonly isSpacer: boolean;
}

interface Step {
  readonly block: number;
  readonly rung: number;
  readonly rank: number;
  readonly isRequired: boolean;
}

interface Fit {
  readonly ladders: readonly Ladder[];
  readonly levels: number[];
}

function isBlank(text: string): boolean {
  return stripAnsi(text).trim() === '';
}

function formsOf(block: BodyBlock): BlockForm[] {
  const compact =
    block.compact === undefined
      ? []
      : [{ lines: block.compact, rank: LABEL_FORM_RANK }];
  return [...compact, ...(block.forms ?? [])];
}

function ladderOf(block: BodyBlock): Ladder {
  const forms = formsOf(block);
  const isRequired = block.rank === REQUIRED;
  const isSpacer = block.lines.length > 0 && block.lines.every(isBlank);
  const ranks = forms.map((form) => form.rank);
  if (!isRequired) ranks.push(isSpacer ? SPACER : block.rank);
  let floor = Number.NEGATIVE_INFINITY;
  return {
    rungs: [block.lines, ...forms.map((form) => form.lines)].concat(
      isRequired ? [] : [[]],
    ),
    // A smaller form never gives way before a fuller one.
    ranks: ranks.map((rank) => (floor = Math.max(floor, rank))),
    isRequired,
    isSpacer,
  };
}

/** Droppable steps before required ones, lowest rank, then latest block. */
function stepOrder(a: Step, b: Step): number {
  return (
    Number(a.isRequired) - Number(b.isRequired) ||
    a.rank - b.rank ||
    b.block - a.block ||
    a.rung - b.rung
  );
}

function stepsOf(ladders: readonly Ladder[]): Step[] {
  return ladders
    .flatMap((ladder, block) =>
      ladder.ranks.map((rank, rung) => ({
        block,
        rung,
        rank,
        isRequired: ladder.isRequired,
      })),
    )
    .sort(stepOrder);
}

function gainOf(ladders: readonly Ladder[], step: Step): number {
  const rungs = ladders[step.block]?.rungs ?? [];
  const before = rungs[step.rung]?.length ?? 0;
  return before - (rungs[step.rung + 1]?.length ?? 0);
}

/** Puts back, highest rank first, what fits the rows left; never a spacer. */
function restore(fit: Fit, applied: readonly Step[], room: number): void {
  let left = room;
  for (const step of [...applied].reverse()) {
    const gain = gainOf(fit.ladders, step);
    const isAtStep = fit.levels[step.block] === step.rung + 1;
    if (fit.ladders[step.block]?.isSpacer || !isAtStep || gain > left) continue;
    fit.levels[step.block] = step.rung;
    left -= gain;
  }
}

function isDropped(ladder: Ladder | undefined, level: number): boolean {
  return (
    ladder !== undefined && !ladder.isRequired && level === ladder.ranks.length
  );
}

/**
 * The form each block keeps in `height` rows, as an index into its fullest
 * lines followed by its forms; null when the block is dropped. Lower ranks
 * give way first (blank spacers before anything), the later of two equal
 * ranks first, so a label never outlives its field. Whatever was given up is
 * then put back, highest rank first, when a larger drop leaves room for it,
 * so the body is never emptier than it has to be.
 */
export function chooseForms(
  blocks: readonly BodyBlock[],
  height: number,
): (number | null)[] {
  const fit: Fit = {
    ladders: blocks.map(ladderOf),
    levels: blocks.map(() => 0),
  };
  let rows = blocks.reduce((total, block) => total + block.lines.length, 0);
  const applied: Step[] = [];
  for (const step of stepsOf(fit.ladders)) {
    if (rows <= height) break;
    rows -= gainOf(fit.ladders, step);
    fit.levels[step.block] = step.rung + 1;
    applied.push(step);
  }
  restore(fit, applied, height - rows);
  return fit.levels.map((level, block) =>
    isDropped(fit.ladders[block], level) ? null : level,
  );
}

/** The tags of the blocks that the body fitted in `height` rows keeps. */
export function drawnTags(
  blocks: readonly BodyBlock[],
  height: number,
): ReadonlySet<string> {
  const levels = chooseForms(blocks, height);
  const tags = new Set<string>();
  blocks.forEach((block, index) => {
    if (block.tag !== undefined && levels[index] !== null) tags.add(block.tag);
  });
  return tags;
}

/** The lines of the blocks that fit `height` rows (see `chooseForms`). */
export function fitBody(
  blocks: readonly BodyBlock[],
  height: number,
): string[] {
  const levels = chooseForms(blocks, height);
  return blocks.flatMap((block, index) => {
    const level = levels[index] ?? null;
    if (level === null) return [];
    const forms = formsOf(block).map((form) => form.lines);
    return [block.lines, ...forms][level] ?? [];
  });
}

/**
 * Required text that may be cut, such as an error: when the required blocks
 * alone overflow, it keeps its first rows, at least one, and its last kept row
 * ends with a visible `…` inside `width` cells.
 */
export function cuttableBlock(
  lines: readonly string[],
  width: number,
): BodyBlock {
  const forms = lines.slice(1).map((_, index) => {
    const kept = lines.slice(0, lines.length - 1 - index);
    const last = kept.length - 1;
    return {
      lines: kept.map((line, row) =>
        row === last ? clip(`${line}${CUT_MARKER}`, width) : line,
      ),
      rank: CUT_FORM_RANK,
    };
  });
  return { lines, rank: REQUIRED, forms };
}
