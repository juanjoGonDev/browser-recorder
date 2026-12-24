import {
  DATE_FORMATS,
  DEFAULT_WINDOW_MS,
  type ElementState,
} from '../../shared/domain/condition.ts';
import type { Locator, Target } from '../../shared/domain/locator.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import {
  EXTRACT_SOURCE_KINDS,
  MAX_LIST_ITEMS,
  TRANSFORM_KINDS,
  type ExtractSource,
  type ResultType,
  type Transform,
} from '../../shared/domain/result-step.ts';
import { FormError } from './clause-builders.ts';
import { formatSeconds, parseWindow, type Checked } from './editor-input.ts';
import {
  chosenKinds,
  LOCALES,
  NONE,
  SLOTS,
  transformsOf,
} from './result-form-transforms.ts';
import { locatorOf, locatorRows, locatorTexts } from './pick-form.ts';
import type { FieldSpec, RowsOf, ValuesForm } from './values-form-types.ts';

export type ResultStep = Extract<
  RecordingEvent,
  { kind: 'assert' | 'extract' }
>;
export type ResultBase = ResultStep | Pick<ResultStep, 'offsetMs' | 'pageId'>;
type Values = ValuesForm['values'];

const STATES: readonly ElementState[] = [
  'visible',
  'hidden',
  'exists',
  'enabled',
  'disabled',
];
const NO_YES = ['no', 'yes'];
const YES_NO = ['yes', 'no'];
const TYPED_KINDS: ReadonlySet<string> = new Set([
  'number',
  'money',
  'boolean',
  'date',
]);
function text(id: string, label: string): FieldSpec {
  return { id, label, kind: 'text' };
}

function choice(
  id: string,
  label: string,
  options: readonly string[],
): FieldSpec {
  return { id, label, kind: 'choice', options };
}

function hasFixedValue(values: Values): boolean {
  return values['source'] === 'count' || values['source'] === 'exists';
}

function slotRows(values: Values): FieldSpec[] {
  const isFilled = SLOTS.map((slot) => (values[slot] ?? NONE) !== NONE);
  const last = isFilled.lastIndexOf(true);
  const shown = Math.min(SLOTS.length, last + 2);
  return SLOTS.slice(0, shown).map((slot, at) =>
    choice(slot, `Transform ${String(at + 1)}`, [NONE, ...TRANSFORM_KINDS]),
  );
}

function settingRows(values: Values): FieldSpec[] {
  const kinds = new Set(chosenKinds(values));
  const isNumeric = kinds.has('number') || kinds.has('money');
  return [
    ...(kinds.has('match')
      ? [text('pattern', 'Pattern'), text('group', 'Group')]
      : []),
    ...(isNumeric ? [choice('locale', 'Format', Object.keys(LOCALES))] : []),
    ...(kinds.has('money') ? [text('currency', 'Currency')] : []),
    ...(kinds.has('date') ? [choice('format', 'Date', DATE_FORMATS)] : []),
  ];
}

function extractRows(values: Values): FieldSpec[] {
  if (hasFixedValue(values)) return [];
  return [
    choice('multiple', 'List', NO_YES),
    ...(values['multiple'] === 'yes' ? [text('maxItems', 'Max items')] : []),
    ...slotRows(values),
    ...settingRows(values),
    choice('required', 'Required', YES_NO),
  ];
}

/** The rows of the assert and extract form; a new step also picks its kind. */
export function resultRows(isNew: boolean): RowsOf {
  return (values) => {
    const isAssert = values['kind'] === 'assert';
    const head = [
      ...(isNew ? [choice('kind', 'Kind', ['extract', 'assert'])] : []),
      text('name', 'Name'),
    ];
    const window = text('window', 'Window (s)');
    if (isAssert) {
      return [
        ...head,
        ...(values['state'] === ''
          ? []
          : [...locatorRows(values), choice('state', 'State', STATES)]),
        window,
        choice('onFalse', 'If false', ['continue', 'stop']),
      ];
    }
    return [
      ...head,
      ...locatorRows(values),
      choice('source', 'Read', EXTRACT_SOURCE_KINDS),
      ...(values['source'] === 'attribute'
        ? [text('attribute', 'Attribute')]
        : []),
      ...extractRows(values),
      window,
    ];
  };
}

export const BLANK: Values = {
  kind: 'extract',
  name: '',
  locator: 'css',
  role: '',
  text: '',
  state: 'visible',
  onFalse: 'continue',
  source: 'text',
  attribute: '',
  multiple: 'no',
  maxItems: '20',
  required: 'yes',
  pattern: '',
  group: '0',
  locale: '1.234,56',
  currency: '',
  format: 'iso',
  window: formatSeconds(DEFAULT_WINDOW_MS),
};

function typeOf(source: string, transforms: readonly Transform[]): ResultType {
  if (source === 'count') return 'number';
  if (source === 'exists') return 'boolean';
  const typed = transforms.find((each) => TYPED_KINDS.has(each.kind));
  return (typed?.kind as ResultType | undefined) ?? 'string';
}

function targetBefore(previous: ResultStep | null): Target | null {
  if (previous?.kind === 'extract') return previous.target;
  const predicate = previous?.condition.predicate;
  return predicate?.kind === 'element' ? predicate.target : null;
}

function isShownAs(values: Values, locator: Locator): boolean {
  return Object.entries(locatorTexts(locator)).every(
    ([key, shown]) => values[key] === shown,
  );
}

function targetOf(values: Values, previous: ResultStep | null): Target {
  const kept = targetBefore(previous);
  if (kept !== null && isShownAs(values, kept.locator)) return kept;
  return {
    locator: locatorOf(values),
    nth: null,
    framePath: kept?.framePath ?? [],
    description: values['text'] ?? '',
  };
}

interface Draft {
  readonly values: Values;
  readonly base: ResultBase;
  readonly previous: ResultStep | null;
  readonly windowMs: number;
}

function assertOf({ values, base, previous, windowMs }: Draft): ResultStep {
  const condition =
    values['state'] === '' && previous?.kind === 'assert'
      ? { ...previous.condition, windowMs }
      : {
          windowMs,
          predicate: {
            kind: 'element' as const,
            target: targetOf(values, previous),
            state: values['state'] as ElementState,
          },
        };
  return {
    kind: 'assert',
    offsetMs: base.offsetMs,
    pageId: base.pageId,
    name: values['name'] ?? '',
    condition,
    onFalse: values['onFalse'] === 'stop' ? 'stop' : 'continue',
  };
}

function sourceOf(values: Values): ExtractSource {
  const kind = values['source'] as ExtractSource['kind'];
  return kind === 'attribute'
    ? { kind, name: (values['attribute'] ?? '').trim() }
    : { kind };
}

function multipleOf(values: Values): { maxItems: number } | null {
  if (values['multiple'] !== 'yes' || hasFixedValue(values)) return null;
  const maxItems = Number(values['maxItems']);
  if (maxItems >= 1 && maxItems <= MAX_LIST_ITEMS) return { maxItems };
  throw new FormError(`Max items: 1 to ${String(MAX_LIST_ITEMS)}.`);
}

function extractOf({ values, base, previous, windowMs }: Draft): ResultStep {
  const kept = previous?.kind === 'extract' ? previous.transforms : [];
  const transforms = hasFixedValue(values) ? [] : transformsOf(values, kept);
  return {
    kind: 'extract',
    offsetMs: base.offsetMs,
    pageId: base.pageId,
    name: values['name'] ?? '',
    target: targetOf(values, previous),
    source: sourceOf(values),
    multiple: multipleOf(values),
    transforms,
    type: typeOf(values['source'] ?? '', transforms),
    isRequired: values['required'] !== 'no',
    windowMs,
  };
}

/** The step the form describes; the loader has the last word on it. */
export function buildResult(
  values: Values,
  base: ResultBase,
): Checked<ResultStep> {
  const window = parseWindow(values['window'] ?? '');
  if (!window.isValid) return window;
  const previous = 'kind' in base ? base : null;
  const draft = { values, base, previous, windowMs: window.value };
  try {
    const value =
      values['kind'] === 'assert' ? assertOf(draft) : extractOf(draft);
    return { isValid: true, value };
  } catch (error) {
    if (!(error instanceof FormError)) throw error;
    return { isValid: false, message: error.message };
  }
}
