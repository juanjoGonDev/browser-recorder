/** The length of a run of characters that is never copied out of a typed value. */
export const GRAM_LENGTH = 4;

/** Every run of `GRAM_LENGTH` units of some texts, looked up in constant time. */
export interface GramIndex {
  /** Whether the `GRAM_LENGTH` units at `at` are a run of an indexed text. */
  has(units: Uint16Array, at: number): boolean;
}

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
class GramTable implements GramIndex {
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

const NOTHING_INDEXED: GramIndex = { has: () => false };

/** Built once per run log: linear in the total length of `texts`. */
export function createGramIndex(texts: readonly Uint16Array[]): GramIndex {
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
