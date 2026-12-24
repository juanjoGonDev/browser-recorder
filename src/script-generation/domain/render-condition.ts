import type {
  CandidateCheck,
  DateRange,
  Predicate,
  PredicateKind,
  ValueSource,
} from '../../shared/domain/condition.ts';
import {
  flattenSteps,
  type PageId,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { jsBoolean, jsNumber, jsString, jsStringArray } from './js-literal.ts';
import { pageVariable, renderTarget } from './render-target.ts';
import {
  renderDayValue,
  renderInputIsTrue,
  renderNumberValue,
  renderTextValue,
} from './render-value.ts';

type IfStep = Extract<RecordingEvent, { kind: 'if' }>;
type PredicateOf<K extends PredicateKind> = Extract<Predicate, { kind: K }>;
type CheckOf<K extends PredicateKind> = Extract<CandidateCheck, { kind: K }>;

/**
 * Where a predicate reads from: the page it looks at, or the candidate a
 * check is evaluated on. A leaf finds its element with `locator`, rendered
 * from its target or standing for the candidate.
 */
interface Scope {
  readonly page: string;
  readonly item: string | null;
}

type Renderers = {
  readonly [K in PredicateKind]: (
    predicate: PredicateOf<K> | CheckOf<K>,
    locator: string,
    scope: Scope,
  ) => string;
};

const FIRST_PAGE = 'page1';

function numberExpression(value: number): string {
  return `Number(${jsString(jsNumber(value))})`;
}

function renderSource(source: ValueSource): string {
  return source.kind === 'attribute'
    ? `{ kind: "attribute", name: ${jsString(source.name)} }`
    : `{ kind: ${jsString(source.kind)} }`;
}

function renderRange(range: DateRange): string {
  return range.kind === 'between'
    ? `{ kind: "between", from: ${renderDayValue(range.from)}, to: ${renderDayValue(range.to)} }`
    : `{ kind: ${jsString(range.kind)}, date: ${renderDayValue(range.date)} }`;
}

function renderTextMatch(
  actual: string,
  predicate: PredicateOf<'text'> | PredicateOf<'url'> | CheckOf<'text'>,
): string {
  const flag = jsBoolean(predicate.isCaseSensitive, 'isCaseSensitive');
  return `probe.text(${actual}, { operator: ${jsString(predicate.operator)}, text: ${renderTextValue(predicate.value)}, isCaseSensitive: ${flag} })`;
}

function renderCompare(
  actual: string,
  predicate:
    | PredicateOf<'count'>
    | PredicateOf<'number'>
    | PredicateOf<'result'>
    | CheckOf<'number'>,
): string {
  return `probe.compare(${actual}, ${jsString(predicate.comparison)}, ${renderNumberValue(predicate.value)})`;
}

/** Each part is a function, so the group stops at the first that decides. */
function renderGroup(
  predicates: readonly (Predicate | CandidateCheck)[],
  scope: Scope,
  group: 'all' | 'any',
): string {
  const parts = predicates.map(
    (predicate) => `async () => ${renderPredicate(predicate, scope)}`,
  );
  return `await probe.${group}([${parts.join(', ')}])`;
}

const RENDERERS: Renderers = {
  element: (p, locator) =>
    `await probe.state(${locator}, ${jsString(p.state)})`,
  text: (p, locator) =>
    renderTextMatch(
      `await probe.read(${locator}, ${renderSource(p.source)})`,
      p,
    ),
  url: (p) => renderTextMatch('probe.url()', p),
  count: (p, locator) => renderCompare(`await probe.count(${locator})`, p),
  number: (p, locator) =>
    renderCompare(
      `await probe.number(${locator}, ${renderSource(p.source)})`,
      p,
    ),
  date: (p, locator) =>
    `probe.inRange(await probe.date(${locator}, ${renderSource(p.source)}, ${jsStringArray(p.formats)}), ${renderRange(p.range)})`,
  // An input is fixed for the run, so it decides at once, never pending.
  result: (p) => renderCompare(`rt.resultNumber(${jsString(p.name)})`, p),
  'input-is-true': (p) => `(${renderInputIsTrue(p.name)} ? HOLDS : FAILS)`,
  some: (p, locator) =>
    `await probe.some(${locator}, ${renderCheckFunction(p.where)}, ${jsNumber(p.maxCandidates)})`,
  not: (p, _locator, scope) =>
    `probe.not(${renderPredicate(p.predicate, scope)})`,
  all: (p, _locator, scope) => renderGroup(p.predicates, scope, 'all'),
  any: (p, _locator, scope) => renderGroup(p.predicates, scope, 'any'),
};

/** The element a leaf reads: the candidate of a check, else its own target. */
function locatorOf(
  predicate: Predicate | CandidateCheck,
  scope: Scope,
): string {
  if (scope.item !== null) return scope.item;
  return 'target' in predicate
    ? renderTarget(scope.page, predicate.target)
    : '';
}

/**
 * A predicate as one JavaScript expression over the runtime's `probe`, which
 * resolves to holds, fails or pending. Every value is a literal or an input
 * the runtime holds: nothing from the recording is evaluated as code.
 */
export function renderPredicate(
  predicate: Predicate | CandidateCheck,
  scope: Scope,
): string {
  const render = RENDERERS[predicate.kind] as (
    value: Predicate | CandidateCheck,
    locator: string,
    scope: Scope,
  ) => string;
  return render(predicate, locatorOf(predicate, scope), scope);
}

/**
 * A candidate check as the function a scan calls with the probe it reads
 * through and the candidate it reads.
 */
export function renderCheckFunction(check: CandidateCheck): string {
  const scope = { page: '', item: 'item' };
  return `async (probe, item) => ${renderPredicate(check, scope)}`;
}

function renderRangeOf(first: number, count: number): string {
  return count === 0
    ? 'null'
    : `[${numberExpression(first)}, ${numberExpression(first + count - 1)}]`;
}

/**
 * The call that observes the condition of the `if` numbered `index` and
 * reports the branch it does not take, by the run-order numbers of its steps.
 */
export function renderDecision(event: IfStep, index: number): string {
  const page = pageVariable(event.pageId);
  const thenCount = flattenSteps(event.then).length;
  const elseCount = flattenSteps(event.else).length;
  const spec = [
    `page: ${page}`,
    `windowMs: ${numberExpression(event.condition.windowMs)}`,
    `then: ${renderRangeOf(index + 1, thenCount)}`,
    `else: ${renderRangeOf(index + 1 + thenCount, elseCount)}`,
  ].join(', ');
  const predicate = renderPredicate(event.condition.predicate, {
    page,
    item: null,
  });
  return `await rt.decide({ ${spec} }, async (probe) => ${predicate})`;
}

/**
 * Tabs opened inside a branch: their variable is declared up front and
 * assigned where the tab opens, so the code after the `if` can see it.
 */
export function pagesOpenedInBranches(
  events: readonly RecordingEvent[],
): ReadonlySet<PageId> {
  const inBranches = events.flatMap((event) =>
    event.kind === 'if' ? flattenSteps([...event.then, ...event.else]) : [],
  );
  return new Set(
    inBranches
      .filter((step) => step.kind === 'page-opened')
      .map((step) => step.pageId)
      .filter((page) => page !== FIRST_PAGE),
  );
}
