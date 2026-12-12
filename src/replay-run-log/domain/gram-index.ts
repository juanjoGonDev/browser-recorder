/** The length of a run of characters that is never copied out of a typed value. */
export const GRAM_LENGTH = 4;

/** Every run of `GRAM_LENGTH` units of some texts, looked up in constant time. */
export interface GramIndex {
  /** Whether the `GRAM_LENGTH` units at `at` are a run of an indexed text. */
  has(units: Uint16Array, at: number): boolean;
  /** Whether the `SHORT_LENGTH` units at `at` are a whole short indexed text. */
  hasShort(units: Uint16Array, at: number): boolean;
}

/** A supplied input of this length has no run of `GRAM_LENGTH` to index. */
export const SHORT_LENGTH = 3;

const MIN_CAPACITY = 16;
const UNIT_BITS = 16;
const HASH_HEAD = 0x9e3779b1;
const HASH_TAIL = 0x85ebca6b;
const HASH_SHIFT = 15;

/** Two units in one 32-bit number. */
function pairAt(units: Uint16Array, at: number): number {
  return (((units[at] ?? 0) << UNIT_BITS) | (units[at + 1] ?? 0)) >>> 0;
}

/**
 * An open-addressing hash set over typed arrays: a run is two 32-bit halves,
 * so a million runs cost a few megabytes and no object each.
 */
class GramTable implements Pick<GramIndex, 'has'> {
  private readonly heads: Uint32Array;
  private readonly tails: Uint32Array;
  private readonly used: Uint8Array;
  private readonly mask: number;

  /** Room for `count` runs at most half full, so a probe ends soon. */
  constructor(count: number) {
    let capacity = MIN_CAPACITY;
    while (capacity < count * 2) capacity *= 2;
    this.heads = new Uint32Array(capacity);
    this.tails = new Uint32Array(capacity);
    this.used = new Uint8Array(capacity);
    this.mask = capacity - 1;
  }

  add(units: Uint16Array, at: number): void {
    const head = pairAt(units, at);
    const tail = pairAt(units, at + 2);
    let slot = this.slotOf(head, tail);
    while (this.used[slot] === 1) {
      if (this.heads[slot] === head && this.tails[slot] === tail) return;
      slot = (slot + 1) & this.mask;
    }
    this.used[slot] = 1;
    this.heads[slot] = head;
    this.tails[slot] = tail;
  }

  has(units: Uint16Array, at: number): boolean {
    if (at < 0 || at + GRAM_LENGTH > units.length) return false;
    const head = pairAt(units, at);
    const tail = pairAt(units, at + 2);
    for (
      let slot = this.slotOf(head, tail);
      this.used[slot] === 1;
      slot = (slot + 1) & this.mask
    ) {
      if (this.heads[slot] === head && this.tails[slot] === tail) return true;
    }
    return false;
  }

  private slotOf(head: number, tail: number): number {
    const mixed = Math.imul(head, HASH_HEAD) ^ Math.imul(tail + 1, HASH_TAIL);
    return (mixed ^ (mixed >>> HASH_SHIFT)) & this.mask;
  }
}

const NOTHING_INDEXED = { has: () => false };
const SHORT_UNIT_RANGE = 2 ** UNIT_BITS;

/** Three units in one number below 2^48, exact in a double. */
function shortKey(units: Uint16Array, at: number): number {
  const [first = 0, second = 0, third = 0] = units.subarray(at, at + 3);
  return (first * SHORT_UNIT_RANGE + second) * SHORT_UNIT_RANGE + third;
}

function createRunTable(texts: readonly Uint16Array[]): Pick<GramIndex, 'has'> {
  let count = 0;
  for (const text of texts) count += Math.max(0, text.length - GRAM_LENGTH + 1);
  if (count === 0) return NOTHING_INDEXED;
  const table = new GramTable(count);
  for (const text of texts) {
    for (let at = 0; at + GRAM_LENGTH <= text.length; at += 1) {
      table.add(text, at);
    }
  }
  return table;
}

/**
 * Built once per run log: linear in the total length of `texts`. `shorts`
 * are the texts of exactly `SHORT_LENGTH` units, matched whole.
 */
export function createGramIndex(
  texts: readonly Uint16Array[],
  shorts: readonly Uint16Array[] = [],
): GramIndex {
  const runs = createRunTable(texts);
  const keys = new Set(shorts.map((text) => shortKey(text, 0)));
  return {
    has: (units, at) => runs.has(units, at),
    hasShort: (units, at) =>
      at >= 0 &&
      at + SHORT_LENGTH <= units.length &&
      keys.has(shortKey(units, at)),
  };
}
