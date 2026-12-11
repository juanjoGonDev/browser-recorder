import {
  DEFAULT_MAX_CANDIDATES,
  MAX_CANDIDATES,
  MAX_PREDICATE_DEPTH,
  type CandidateCheck,
  type Predicate,
} from '../../shared/domain/condition.ts';
import type { Target } from '../../shared/domain/locator.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import {
  ELEMENT_STATES,
  child,
  pathOf,
  pick,
  readComparison,
  readFormats,
  readGroup,
  readRange,
  readSource,
  readTarget,
  readTextMatch,
  type Node,
} from './parse-leaves.ts';

type CheckKind = CandidateCheck['kind'];
type Reader = (node: Node, depth: number) => CandidateCheck;
type Some = Extract<Predicate, { kind: 'some' }>;

function readChecks(node: Node, depth: number): readonly CandidateCheck[] {
  return readGroup(node, (item) => readCheck(item, depth));
}

const CHECK_READERS: { readonly [K in CheckKind]: Reader } = {
  element: (node) => ({
    kind: 'element',
    state: pick(node, 'state', ELEMENT_STATES),
  }),
  text: (node) => ({
    kind: 'text',
    source: readSource(child(node, 'source')),
    ...readTextMatch(node),
  }),
  number: (node) => ({
    kind: 'number',
    source: readSource(child(node, 'source')),
    ...readComparison(node),
  }),
  date: (node) => ({
    kind: 'date',
    source: readSource(child(node, 'source')),
    formats: readFormats(node),
    range: readRange(child(node, 'range')),
  }),
  not: (node, depth) => ({
    kind: 'not',
    predicate: readCheck(child(node, 'predicate'), depth),
  }),
  all: (node, depth) => ({ kind: 'all', predicates: readChecks(node, depth) }),
  any: (node, depth) => ({ kind: 'any', predicates: readChecks(node, depth) }),
};

const GROUPS: ReadonlySet<CheckKind> = new Set(['not', 'all', 'any']);

function readCheck(node: Node, depth: number): CandidateCheck {
  const kind = pick(node, 'kind', Object.keys(CHECK_READERS) as CheckKind[]);
  if (GROUPS.has(kind) && depth >= MAX_PREDICATE_DEPTH) {
    return fail(
      node.field,
      `a check nested at most ${String(MAX_PREDICATE_DEPTH)} deep`,
    );
  }
  return CHECK_READERS[kind](node, depth + 1);
}

/** What a pick-first or a some checks on each candidate. */
export function readCandidateCheck(node: Node): CandidateCheck {
  return readCheck(node, 0);
}

/** A target that stands for every match, never one of them. */
export function readEveryMatch(node: Node, name: string): Target {
  const target = readTarget(child(node, name));
  return target.nth === null
    ? target
    : fail(`${pathOf(node, name)}.nth`, 'null: it stands for every match');
}

/** How many candidates are looked at; omitted is the default. */
export function readMaxCandidates(node: Node): number {
  const value = node.fields['maxCandidates'] ?? DEFAULT_MAX_CANDIDATES;
  const isCount =
    Number.isInteger(value) &&
    Number(value) >= 1 &&
    Number(value) <= MAX_CANDIDATES;
  return isCount
    ? (value as number)
    : fail(
        pathOf(node, 'maxCandidates'),
        `a whole number from 1 to ${String(MAX_CANDIDATES)}`,
      );
}

/** The `some` predicate: true when a candidate satisfies `where`. */
export function readSome(node: Node): Some {
  return {
    kind: 'some',
    target: readEveryMatch(node, 'target'),
    where: readCandidateCheck(child(node, 'where')),
    maxCandidates: readMaxCandidates(node),
  };
}
