import {
  MAX_PREDICATE_DEPTH,
  type Condition,
  type Predicate,
  type PredicateKind,
} from '../../shared/domain/condition.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import { readSome } from './parse-candidate-check.ts';
import {
  ELEMENT_STATES,
  child,
  nodeOf,
  pathOf,
  pick,
  readComparison,
  readElement,
  readGroup,
  readTarget,
  readTextMatch,
  readWindow,
  readFormats,
  readRange,
  type Node,
} from './parse-leaves.ts';
import { readInputName } from './parse-value-sources.ts';
import { readResultName } from './parse-result-name.ts';

type Reader<T> = (node: Node, depth: number) => T;

function readPredicates(node: Node, depth: number): readonly Predicate[] {
  return readGroup(node, (item) => readPredicate(item, depth));
}

const PREDICATE_READERS: { readonly [K in PredicateKind]: Reader<Predicate> } =
  {
    element: (node) => ({
      kind: 'element',
      target: readTarget(child(node, 'target')),
      state: pick(node, 'state', ELEMENT_STATES),
    }),
    text: (node) => ({
      kind: 'text',
      ...readElement(node),
      ...readTextMatch(node),
    }),
    url: (node) => ({ kind: 'url', ...readTextMatch(node) }),
    count: (node) => ({
      kind: 'count',
      target: readTarget(child(node, 'target')),
      ...readComparison(node),
    }),
    number: (node) => ({
      kind: 'number',
      ...readElement(node),
      ...readComparison(node),
    }),
    date: (node) => ({
      kind: 'date',
      ...readElement(node),
      formats: readFormats(node),
      range: readRange(child(node, 'range')),
    }),
    result: (node) => ({
      kind: 'result',
      name: readResultName(node),
      ...readComparison(node),
    }),
    'input-is-true': (node) => ({
      kind: 'input-is-true',
      name: readInputName(node.fields['name'], pathOf(node, 'name')),
    }),
    some: (node) => readSome(node),
    not: (node, depth) => ({
      kind: 'not',
      predicate: readPredicate(child(node, 'predicate'), depth),
    }),
    all: (node, depth) => ({
      kind: 'all',
      predicates: readPredicates(node, depth),
    }),
    any: (node, depth) => ({
      kind: 'any',
      predicates: readPredicates(node, depth),
    }),
  };

const GROUP_KINDS: ReadonlySet<PredicateKind> = new Set(['not', 'all', 'any']);

function readPredicate(node: Node, depth: number): Predicate {
  const kinds = Object.keys(PREDICATE_READERS) as PredicateKind[];
  const kind = pick(node, 'kind', kinds);
  if (GROUP_KINDS.has(kind) && depth >= MAX_PREDICATE_DEPTH) {
    return fail(
      node.field,
      `a predicate nested at most ${String(MAX_PREDICATE_DEPTH)} deep`,
    );
  }
  return PREDICATE_READERS[kind](node, depth + 1);
}

/**
 * A condition validated to its last field. Every compared value is a
 * reference with a `kind`, so a later kind can be added without breaking a
 * stored file.
 */
export function parseCondition(value: unknown, field: string): Condition {
  const node = nodeOf(value, field);
  const windowMs = readWindow(node);
  const predicate = readPredicate(child(node, 'predicate'), 0);
  return { predicate, windowMs };
}
