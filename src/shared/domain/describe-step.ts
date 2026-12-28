import type {
  CandidateCheck,
  Condition,
  DateRange,
  DateValue,
  NumberValue,
  Predicate,
  PredicateKind,
  TextValue,
  ValueSource,
} from './condition.ts';
import type { Target } from './locator.ts';
import type { RecordingEvent, RecordingEventKind } from './recording-event.ts';
import type { InputSource, TemplateSource } from './recording-inputs.ts';
import { reduceUrl } from './reduce-url.ts';
import { sanitize } from './terminal-text.ts';
import { parseTemplate, placeholdersOf } from './text-template.ts';

export interface StepDescription {
  readonly kind: string;
  readonly target: string;
}

type Of<K extends RecordingEventKind> = Extract<RecordingEvent, { kind: K }>;

/** Where a step's URL is shown from: its reduced form unless a caller says otherwise. */
export type PlaceOf = (url: string) => string;

type Describers = {
  readonly [K in RecordingEventKind]: (event: Of<K>, place: PlaceOf) => string;
};

const FIRST_PAGE = 'page1';

/**
 * Where a URL points and nothing it carries: origin and path for web URLs, the
 * scheme alone for data, file and blob. Text that is not a URL keeps what
 * precedes its query so a stray address stays readable.
 */
function placeOf(url: string): string {
  if (!URL.canParse(url)) return url.split(/[?#]/u)[0] ?? '';
  return reduceUrl(url);
}

function targetText(target: Target): string {
  return target.description;
}

function filesText(count: number): string {
  return `${String(count)} ${count === 1 ? 'file' : 'files'}`;
}

/** One character may be part of a typed secret: only named keys are shown. */
function isTypedCharacter(key: string): boolean {
  return Array.from(key).length === 1;
}

function describePress(event: Of<'press'>): string {
  const field = event.target === null ? '' : targetText(event.target);
  if (isTypedCharacter(event.key)) return field;
  return field === '' ? event.key : `${event.key} in ${field}`;
}

/** An input as a template writes it: `{from|dd/MM/yyyy}`. */
function inputText(name: string, ...details: (string | undefined)[]): string {
  const parts = [name, ...details.filter((detail) => detail !== undefined)];
  return `{${parts.join('|')}}`;
}

/**
 * Where a bound value comes from, never what it resolves to. A sensitive
 * fill shows only the inputs of its template: its literal text may be part
 * of a secret.
 */
export function valueSourceText(
  value: InputSource | TemplateSource,
  isSensitive: boolean,
): string {
  if (value.kind === 'input') {
    return inputText(value.name, value.format, value.language);
  }
  if (!isSensitive) return value.text;
  const parsed = parseTemplate(value.text);
  const placeholders =
    parsed.kind === 'parsed' ? placeholdersOf(parsed.parts) : [];
  return placeholders
    .map((each) => inputText(each.name, each.format))
    .join(' ');
}

/** `user:password@` of a literal authority, like `reduceUrl` drops it. */
const CREDENTIALS = /^([a-z][a-z\d+.-]*:\/\/)[^/?#]*@/iu;

// The query is stripped as for a recorded URL, where it may carry a token;
// the inputs it uses stay visible.
function urlTemplateText(written: string): string {
  const text = written.replace(CREDENTIALS, '$1');
  const cut = text.search(/[?#]/u);
  if (cut < 0) return text;
  const tail = { kind: 'template', text: text.slice(cut) } as const;
  const inputs = valueSourceText(tail, true);
  const base = text.slice(0, cut);
  return inputs === '' ? base : `${base} ← ${inputs}`;
}

function describeFill(event: Of<'fill'>): string {
  const field = targetText(event.target);
  if (typeof event.value === 'string') return field;
  return `${field} ← ${valueSourceText(event.value, event.isSensitive)}`;
}

const MS_PER_SECOND = 1000;

type PredicateOf<K extends PredicateKind> = Extract<Predicate, { kind: K }>;

function sourceName(source: ValueSource): string {
  return source.kind === 'attribute' ? source.name : source.kind;
}

function readText(source: ValueSource, target: Target): string {
  return `${sourceName(source)} of ${targetText(target)}`;
}

function textValueText(value: TextValue, place: PlaceOf = (text) => text) {
  return value.kind === 'input'
    ? inputText(value.name)
    : `"${place(value.text)}"`;
}

function numberText(value: NumberValue): string {
  return value.kind === 'input' ? inputText(value.name) : String(value.number);
}

function dateText(date: DateValue): string {
  if (date.kind === 'input') return inputText(date.name);
  if (date.kind === 'absolute') return date.date;
  if (date.days === 0) return 'today';
  return `today${date.days > 0 ? '+' : ''}${String(date.days)}`;
}

function rangeText(range: DateRange): string {
  if (range.kind === 'between') {
    return `between ${dateText(range.from)} and ${dateText(range.to)}`;
  }
  return `${range.kind.replaceAll('-', ' ')} ${dateText(range.date)}`;
}

function caseText(isCaseSensitive: boolean): string {
  return isCaseSensitive ? '' : ' (any case)';
}

/** A nested group in parentheses, so `and` and `or` read unambiguously. */
function operand(predicate: Predicate, place: PlaceOf): string {
  const text = predicateText(predicate, place);
  const isGroup = predicate.kind === 'all' || predicate.kind === 'any';
  return isGroup ? `(${text})` : text;
}

type CheckDescribers = {
  readonly [K in CandidateCheck['kind']]: (
    check: Extract<CandidateCheck, { kind: K }>,
  ) => string;
};

/** A nested group in parentheses, as `operand` does for a predicate. */
function checkOperand(check: CandidateCheck): string {
  const text = checkText(check);
  return check.kind === 'all' || check.kind === 'any' ? `(${text})` : text;
}

const checkDescribers: CheckDescribers = {
  element: ({ state }) => (state === 'exists' ? 'exists' : `is ${state}`),
  text: (c) =>
    `${sourceName(c.source)} ${c.operator} ${textValueText(c.value)}${caseText(c.isCaseSensitive)}`,
  number: (c) =>
    `number in ${sourceName(c.source)} ${c.comparison} ${numberText(c.value)}`,
  date: (c) => `date in ${sourceName(c.source)} ${rangeText(c.range)}`,
  not: (c) => `not (${checkText(c.predicate)})`,
  all: (c) => c.predicates.map(checkOperand).join(' and '),
  any: (c) => c.predicates.map(checkOperand).join(' or '),
};

function checkText(check: CandidateCheck): string {
  const describe = checkDescribers[check.kind] as (
    value: CandidateCheck,
  ) => string;
  return describe(check);
}

type PredicateDescribers = {
  readonly [K in PredicateKind]: (
    predicate: PredicateOf<K>,
    place: PlaceOf,
  ) => string;
};

const predicateDescribers: PredicateDescribers = {
  element: ({ target, state }) =>
    `${targetText(target)} ${state === 'exists' ? 'exists' : `is ${state}`}`,
  text: (p) =>
    `${readText(p.source, p.target)} ${p.operator} ${textValueText(p.value)}${caseText(p.isCaseSensitive)}`,
  url: (p, place) =>
    `URL ${p.operator} ${textValueText(p.value, place)}${caseText(p.isCaseSensitive)}`,
  count: (p) =>
    `count of ${targetText(p.target)} ${p.comparison} ${numberText(p.value)}`,
  number: (p) =>
    `number in ${readText(p.source, p.target)} ${p.comparison} ${numberText(p.value)}`,
  date: (p) => `date in ${readText(p.source, p.target)} ${rangeText(p.range)}`,
  result: (p) => `result ${p.name} ${p.comparison} ${numberText(p.value)}`,
  'input-is-true': (p) => `${inputText(p.name)} is true`,
  some: (p) => `some of ${targetText(p.target)} where ${checkText(p.where)}`,
  not: (p, place) => `not (${predicateText(p.predicate, place)})`,
  all: (p, place) =>
    p.predicates.map((each) => operand(each, place)).join(' and '),
  any: (p, place) =>
    p.predicates.map((each) => operand(each, place)).join(' or '),
};

function predicateText(predicate: Predicate, place: PlaceOf): string {
  const describe = predicateDescribers[predicate.kind] as (
    value: Predicate,
    place: PlaceOf,
  ) => string;
  return describe(predicate, place);
}

/**
 * What a condition checks, values included: they are written by whoever
 * edits the recording, not typed into the page. URLs lose their query.
 */
export function describeCondition(
  condition: Condition,
  place: PlaceOf = placeOf,
): string {
  return predicateText(condition.predicate, place);
}

const DIALOG_TEXT_LIMIT = 80;
const NO_ANSWER = 'no answer';

function describeDialog(event: Of<'dialog'>): string {
  const text =
    event.message.length > DIALOG_TEXT_LIMIT
      ? `${event.message.slice(0, DIALOG_TEXT_LIMIT)}…`
      : event.message;
  return `${event.dialogType} "${text}" → ${event.action ?? NO_ANSWER}`;
}

/**
 * What a step acts on, never what it types: fill, select and dialog values
 * can be secrets and the terminal may be a CI log.
 */
const describers: Describers = {
  // A template is written by whoever edits the recording, like a condition.
  goto: (event, place) =>
    typeof event.url === 'string'
      ? place(event.url)
      : urlTemplateText(event.url.text),
  'wait-for-url': (event, place) => place(event.url),
  reload: () => '',
  'go-back': () => '',
  'go-forward': () => '',
  'page-closed': () => '',
  click: (event) => targetText(event.target),
  dblclick: (event) => targetText(event.target),
  hover: (event) => targetText(event.target),
  check: (event) => targetText(event.target),
  fill: describeFill,
  'select-option': (event) => targetText(event.target),
  press: describePress,
  scroll: (event) => `x ${String(event.x)}, y ${String(event.y)}`,
  'drag-and-drop': (event) =>
    `${targetText(event.source)} → ${targetText(event.target)}`,
  'set-input-files': (event) => filesText(event.fileNames.length),
  dialog: describeDialog,
  'page-opened': (event, place) => place(event.url),
  if: (event, place) =>
    `${describeCondition(event.condition, place)} within ${String(event.condition.windowMs / MS_PER_SECOND)} s`,
  'pick-first': describePick,
  repeat: describeRepeat,
  assert: (event) => {
    const stop = event.onFalse === 'stop' ? ', stop when false' : '';
    return `${event.name}: ${event.condition.predicate.kind}${stop}`;
  },
  extract: describeExtract,
};

export function describePick(event: Of<'pick-first'>): string {
  const { action } = event;
  const picked = `first of ${targetText(event.target)} where ${checkText(event.where)}`;
  if (action.kind === 'click') return picked;
  // A typed value may be a secret: only the inputs it names are shown.
  const value =
    typeof action.value === 'string'
      ? ''
      : ` ${valueSourceText(action.value, true)}`;
  return `${picked}, fill${value}`;
}

export function describeRepeat(event: Of<'repeat'>, place: PlaceOf): string {
  const { until } = event;
  const seconds = String(until.windowMs / MS_PER_SECOND);
  return `until ${describeCondition(until, place)} within ${seconds} s, at most ${String(event.maxIterations)} times`;
}

export function describeAssert(event: Of<'assert'>, place: PlaceOf): string {
  const seconds = String(event.condition.windowMs / MS_PER_SECOND);
  const stop = event.onFalse === 'stop' ? ', stop when false' : '';
  return `${event.name}: ${describeCondition(event.condition, place)} within ${seconds} s${stop}`;
}

export function describeExtract(event: Of<'extract'>): string {
  const list = event.multiple === null ? '' : ' list';
  const source =
    event.source.kind === 'attribute' ? event.source.name : event.source.kind;
  return `${event.name} (${event.type}${list}): ${source} of ${targetText(event.target)}`;
}

/** The page a step runs on, before its target; nothing for the first page. */
export function pageTagOf(event: RecordingEvent): string {
  return event.pageId === FIRST_PAGE ? '' : `[${event.pageId}] `;
}

/**
 * What a step acts on. A caller that reduces URLs itself, such as the run log
 * that must look for typed values in the original text first, passes `place`.
 */
export function describeStep(
  event: RecordingEvent,
  place: PlaceOf = placeOf,
): StepDescription {
  const describe = describers[event.kind] as (
    value: RecordingEvent,
    place: PlaceOf,
  ) => string;
  return {
    kind: event.kind,
    target: sanitize(pageTagOf(event) + describe(event, place)),
  };
}
