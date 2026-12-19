/** A half-open range of UTF-16 code units. */
export type Range = readonly [start: number, end: number];

export interface MultiPatternMatcher {
  /**
   * Every position covered by a match of any pattern, as sorted ranges where
   * overlapping and touching matches are one.
   */
  find(units: Uint16Array): Range[];
}

const ROOT = 0;
const NO_NODE = 0;
const INITIAL_TABLE_SIZE = 64;
const MAX_LOAD_NUMERATOR = 3;
const MAX_LOAD_DENOMINATOR = 4;
const HASH_NODE = 0x9e3779b1;
const HASH_UNIT = 0x85ebca6b;
const HASH_SHIFT = 15;

/** No unit leads from the node to the node right after it. */
const NO_CHAIN = -1;

/**
 * Transitions of the trie. Inserting a pattern makes each new node the child
 * of the node made just before it, so most nodes lead to the next node by one
 * unit: that unit is kept in an array, read in order and cheap to reach. Any
 * other transition is in one open-addressing hash table over typed arrays: a
 * lookup costs a few reads whatever the alphabet, and no node owns a
 * collection of its own, so a million nodes stay cheap.
 */
class TransitionTable {
  private readonly chainUnits: Int32Array;
  private readonly capacity: number;
  private readonly nodes: Int32Array;
  private readonly units: Uint16Array;
  private readonly targets: Int32Array;

  /**
   * Sized for `expected` transitions, one per node a trie of that many units
   * can have, so it never fills up; patterns that share prefixes need fewer.
   */
  constructor(expected: number) {
    this.chainUnits = new Int32Array(expected + 1).fill(NO_CHAIN);
    this.capacity = capacityFor(expected);
    this.nodes = new Int32Array(this.capacity);
    this.units = new Uint16Array(this.capacity);
    this.targets = new Int32Array(this.capacity);
  }

  /** The node reached from `node` by `unit`, or 0 when there is none. */
  get(node: number, unit: number): number {
    if (this.chainUnits[node] === unit) return node + 1;
    const mask = this.capacity - 1;
    let slot = slotOf(node, unit, mask);
    while (this.targets[slot] !== NO_NODE) {
      if (this.nodes[slot] === node && this.units[slot] === unit) {
        return this.targets[slot] ?? NO_NODE;
      }
      slot = (slot + 1) & mask;
    }
    return NO_NODE;
  }

  set(node: number, unit: number, target: number): void {
    if (target === node + 1) {
      this.chainUnits[node] = unit;
      return;
    }
    const mask = this.capacity - 1;
    let slot = slotOf(node, unit, mask);
    while (this.targets[slot] !== NO_NODE) slot = (slot + 1) & mask;
    this.nodes[slot] = node;
    this.units[slot] = unit;
    this.targets[slot] = target;
  }
}

/** Room for `expected` transitions at most three quarters full. */
function capacityFor(expected: number): number {
  let capacity = INITIAL_TABLE_SIZE;
  while (capacity * MAX_LOAD_NUMERATOR < expected * MAX_LOAD_DENOMINATOR) {
    capacity *= 2;
  }
  return capacity;
}

function slotOf(node: number, unit: number, mask: number): number {
  const mixed = Math.imul(node, HASH_NODE) ^ Math.imul(unit + 1, HASH_UNIT);
  return (mixed ^ (mixed >>> HASH_SHIFT)) & mask;
}

interface Trie {
  readonly table: TransitionTable;
  readonly firstChild: Int32Array;
  readonly nextSibling: Int32Array;
  readonly unitOf: Uint16Array;
  /** Length of the longest pattern that ends at the node. */
  readonly longest: Int32Array;
  nodeCount: number;
}

function createTrie(totalUnits: number): Trie {
  const size = totalUnits + 1;
  return {
    table: new TransitionTable(totalUnits),
    firstChild: new Int32Array(size),
    nextSibling: new Int32Array(size),
    unitOf: new Uint16Array(size),
    longest: new Int32Array(size),
    nodeCount: 1,
  };
}

function childOf(trie: Trie, parent: number, unit: number): number {
  const existing = trie.table.get(parent, unit);
  if (existing !== NO_NODE) return existing;
  const created = trie.nodeCount;
  trie.nodeCount += 1;
  trie.table.set(parent, unit, created);
  trie.unitOf[created] = unit;
  trie.nextSibling[created] = trie.firstChild[parent] ?? NO_NODE;
  trie.firstChild[parent] = created;
  return created;
}

function insert(trie: Trie, pattern: Uint16Array): void {
  let node = ROOT;
  for (let index = 0; index < pattern.length; index += 1) {
    node = childOf(trie, node, pattern[index] ?? 0);
  }
  trie.longest[node] = pattern.length;
}

/** The node the longest proper suffix of `child` leads to. */
function failureOf(
  trie: Trie,
  fail: Int32Array,
  edge: { readonly parent: number; readonly unit: number },
): number {
  let state = fail[edge.parent] ?? ROOT;
  while (state !== ROOT && trie.table.get(state, edge.unit) === NO_NODE) {
    state = fail[state] ?? ROOT;
  }
  return trie.table.get(state, edge.unit);
}

function forEachChild(
  trie: Trie,
  node: number,
  visit: (child: number) => void,
): void {
  for (
    let child = trie.firstChild[node] ?? NO_NODE;
    child !== NO_NODE;
    child = trie.nextSibling[child] ?? NO_NODE
  ) {
    visit(child);
  }
}

/**
 * Breadth-first, so a node's failure link points at a shallower node whose own
 * link is already set; `longest` also takes the longest pattern ending at the
 * failure link, which is how every match ending at a position is found.
 */
function linkFailures(trie: Trie): Int32Array {
  const fail = new Int32Array(trie.nodeCount);
  const queue = new Int32Array(trie.nodeCount);
  let tail = 0;
  const enqueue = (child: number): void => {
    queue[tail] = child;
    tail += 1;
  };
  forEachChild(trie, ROOT, enqueue);
  for (let head = 0; head < tail; head += 1) {
    const parent = queue[head] ?? ROOT;
    forEachChild(trie, parent, (child) => {
      const unit = trie.unitOf[child] ?? 0;
      const link = failureOf(trie, fail, { parent, unit });
      fail[child] = link;
      const inherited = trie.longest[link] ?? 0;
      trie.longest[child] = Math.max(trie.longest[child] ?? 0, inherited);
      enqueue(child);
    });
  }
  return fail;
}

/** Ranges in start order; matches arrive in end order, so a new one only reaches the last ranges. */
class MergedRanges {
  private readonly starts: number[] = [];
  private readonly ends: number[] = [];

  add(start: number, end: number): void {
    let merged = start;
    while (this.ends.length > 0 && (this.ends.at(-1) ?? 0) >= merged) {
      merged = Math.min(merged, this.starts.at(-1) ?? merged);
      this.starts.pop();
      this.ends.pop();
    }
    this.starts.push(merged);
    this.ends.push(end);
  }

  toRanges(): Range[] {
    return this.starts.map((start, index): Range => [
      start,
      this.ends[index] ?? start,
    ]);
  }
}

function scan(trie: Trie, fail: Int32Array, units: Uint16Array): Range[] {
  const found = new MergedRanges();
  let state = ROOT;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index] ?? 0;
    while (state !== ROOT && trie.table.get(state, unit) === NO_NODE) {
      state = fail[state] ?? ROOT;
    }
    state = trie.table.get(state, unit);
    const length = trie.longest[state] ?? 0;
    if (length > 0) found.add(index + 1 - length, index + 1);
  }
  return found.toRanges();
}

/**
 * An Aho-Corasick automaton: building costs the total length of the patterns
 * and scanning costs the length of the text, whatever the patterns share.
 */
export function createMultiPatternMatcher(
  patterns: readonly Uint16Array[],
): MultiPatternMatcher {
  const total = patterns.reduce((sum, pattern) => sum + pattern.length, 0);
  const trie = createTrie(total);
  for (const pattern of patterns) insert(trie, pattern);
  const fail = linkFailures(trie);
  return { find: (units) => scan(trie, fail, units) };
}
