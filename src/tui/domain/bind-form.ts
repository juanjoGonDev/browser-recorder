import {
  DATE_FORMATS,
  type DateFormat,
} from '../../shared/domain/condition.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import {
  ACCEPTED_TYPES,
  type FillValue,
  type InputDeclaration,
  type MonthLanguage,
  type UrlValue,
} from '../../shared/domain/recording-inputs.ts';
import {
  parseTemplate,
  templateOrigin,
} from '../../shared/domain/text-template.ts';
import { checkFillText, checkStepUrl, type Checked } from './editor-input.ts';
import type { FieldSpec, RowsOf, ValuesForm } from './values-form-types.ts';
import { startForm } from './values-form.ts';

type Values = ValuesForm['values'];
/** The steps a value can be bound on: what a fill types, where a goto goes. */
export type BindableStep = Extract<RecordingEvent, { kind: 'fill' | 'goto' }>;

const LONG_MONTH: DateFormat = 'd MMMM yyyy';
const LANGUAGES: readonly MonthLanguage[] = ['en', 'es'];
const ORIGIN_RULE =
  'start with the literal http(s) origin, then / ? or # before any placeholder';

function inputsFor(inputs: readonly InputDeclaration[]): InputDeclaration[] {
  return inputs.filter((input) => ACCEPTED_TYPES.fill.includes(input.type));
}

function sourcesOf(event: BindableStep, inputs: readonly InputDeclaration[]) {
  const hasInput = event.kind === 'fill' && inputsFor(inputs).length > 0;
  return ['literal', ...(hasInput ? ['input'] : []), 'template'];
}

function sensitiveFill(event: BindableStep): boolean {
  return event.kind === 'fill' && event.isSensitive;
}

function inputRows(values: Values, inputs: readonly InputDeclaration[]) {
  const names = inputsFor(inputs).map((input) => input.name);
  const rows: FieldSpec[] = [
    { id: 'input', label: 'Input', kind: 'choice', options: names },
  ];
  const picked = inputs.find((input) => input.name === values['input']);
  if (picked?.type !== 'date') return rows;
  rows.push({
    id: 'format',
    label: 'Format',
    kind: 'choice',
    options: ['', ...DATE_FORMATS],
  });
  if (values['format'] === LONG_MONTH) {
    rows.push({
      id: 'language',
      label: 'Language',
      kind: 'choice',
      options: LANGUAGES,
    });
  }
  return rows;
}

/** The rows of a binding form: the source, then the fields it needs. */
export function bindRows(
  event: BindableStep,
  inputs: readonly InputDeclaration[],
): RowsOf {
  const label = event.kind === 'goto' ? 'URL' : 'Text';
  const kind = sensitiveFill(event) ? 'secret' : 'text';
  return (values) => [
    {
      id: 'source',
      label: 'Source',
      kind: 'choice',
      options: sourcesOf(event, inputs),
    },
    ...(values['source'] === 'input' ? inputRows(values, inputs) : []),
    ...(values['source'] === 'template'
      ? [{ id: 'template', label: 'Template', kind: 'text' } as const]
      : []),
    ...(values['source'] === 'literal'
      ? [{ id: 'text', label, kind } as const]
      : []),
  ];
}

function currentValue(event: BindableStep): FillValue | UrlValue {
  return event.kind === 'goto' ? event.url : event.value;
}

/** The form of the step's value as it stands. */
export function bindFormOf(
  event: BindableStep,
  inputs: readonly InputDeclaration[],
): ValuesForm {
  const value = currentValue(event);
  const blank = {
    source: 'literal',
    text: '',
    input: inputsFor(inputs)[0]?.name ?? '',
    format: '',
    language: 'en',
    template: '',
  };
  if (typeof value === 'string') {
    return startForm({ ...blank, text: sensitiveFill(event) ? '' : value });
  }
  if (value.kind === 'template') {
    return startForm({ ...blank, source: 'template', template: value.text });
  }
  return startForm({
    ...blank,
    source: 'input',
    input: value.name,
    format: value.format ?? '',
    language: value.language ?? 'en',
  });
}

function refuse(field: string, message: string): Checked<never> {
  return { isValid: false, message: `${field}: ${message}` };
}

function templateValue(event: BindableStep, text: string) {
  const parsed = parseTemplate(text);
  if (parsed.kind === 'invalid') return refuse('Template', `${parsed.reason}.`);
  const isOpen = event.kind === 'goto' && templateOrigin(parsed.parts) === null;
  if (isOpen) return refuse('Template', `${ORIGIN_RULE}.`);
  return { isValid: true, value: { kind: 'template', text } } as const;
}

function inputValue(values: Values, inputs: readonly InputDeclaration[]) {
  const name = values['input'] ?? '';
  const picked = inputs.find((input) => input.name === name);
  if (picked === undefined) return refuse('Input', 'pick an input.');
  const format = DATE_FORMATS.find((each) => each === values['format']);
  const language = LANGUAGES.find((each) => each === values['language']);
  const isDate = picked.type === 'date';
  return {
    isValid: true,
    value: {
      kind: 'input',
      name,
      ...(isDate && format !== undefined ? { format } : {}),
      ...(isDate && format === LONG_MONTH && language !== undefined
        ? { language }
        : {}),
    },
  } as const;
}

function literalValue(event: BindableStep, text: string) {
  const checked =
    event.kind === 'goto'
      ? checkStepUrl(text)
      : checkFillText(text, sensitiveFill(event));
  return checked.isValid
    ? checked
    : refuse(event.kind === 'goto' ? 'URL' : 'Text', checked.message);
}

/** The value a form describes, or the reason it cannot be the step's. */
export function buildBinding(
  event: BindableStep,
  inputs: readonly InputDeclaration[],
  values: Values,
): Checked<FillValue | UrlValue> {
  if (values['source'] === 'template') {
    return templateValue(event, values['template'] ?? '');
  }
  if (values['source'] === 'input') return inputValue(values, inputs);
  return literalValue(event, values['text'] ?? '');
}
