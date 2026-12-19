import type { DateFormat, DayValue } from './condition.ts';

/** Inputs one recording may declare. */
export const MAX_INPUTS = 20;
/** Safe as a script comment, a JSON key and terminal text. */
export const INPUT_NAME_PATTERN = /^[a-z][A-Za-z0-9_]{0,31}$/u;
export const MAX_DESCRIPTION_LENGTH = 200;
/** Characters of a string input's value and of its bounds. */
export const MAX_STRING_INPUT_LENGTH = 2000;
export const MAX_OPTIONS = 50;
export const MAX_TEMPLATE_LENGTH = 2000;
export const MAX_PLACEHOLDERS = 10;
/**
 * Bytes of the JSON object a run reads its inputs from. The object travels in
 * one environment variable and Windows caps the whole environment block at
 * 32,767 characters, so this stays well under it.
 */
export const MAX_INPUTS_JSON_BYTES = 16_384;

export type InputType = 'string' | 'number' | 'boolean' | 'date';
/** The language of month names in a `d MMMM yyyy` date. */
export type MonthLanguage = 'en' | 'es';

// The default is typed by its input: `default` names the value of any type,
// not a yes/no question, even when the input is a boolean.
interface InputBase<T extends InputType, V> {
  readonly name: string;
  readonly type: T;
  readonly description?: string;
  /** A required input has no default; an optional one always has one. */
  readonly isRequired: boolean;
  readonly default?: V;
}

export type StringInput = InputBase<'string', string> & {
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly options?: readonly string[];
  /** Required, never offered as options, never shown, logged or put in argv. */
  readonly isSensitive?: boolean;
};
export type NumberInput = InputBase<'number', number> & {
  readonly min?: number;
  readonly max?: number;
  readonly isInteger?: boolean;
};
export type BooleanInput = InputBase<'boolean', boolean>;
export type DateInput = InputBase<'date', DayValue> & {
  readonly min?: DayValue;
  readonly max?: DayValue;
};

/** A typed parameter a recording asks for when it is replayed. */
export type InputDeclaration =
  StringInput | NumberInput | BooleanInput | DateInput;

/** Resolved values; a date is a calendar day written `yyyy-MM-dd`. */
export type InputValue = string | number | boolean;
export type InputValues = Readonly<Record<string, InputValue>>;

/** The resolved values of one run and the day relative dates were read on. */
export interface ResolvedInputs {
  readonly values: InputValues;
  readonly today: string;
}

/** A whole input as a step's value; a date is written in `format`. */
export interface InputSource {
  readonly kind: 'input';
  readonly name: string;
  readonly format?: DateFormat;
  readonly language?: MonthLanguage;
}

/** Text with `{name}` or `{name|format}` placeholders; `{{` and `}}` escape. */
export interface TemplateSource {
  readonly kind: 'template';
  readonly text: string;
}

/** What a fill types: recorded text, an input, or a template. */
export type FillValue = string | InputSource | TemplateSource;
/** Where a goto goes: a recorded URL or a template whose origin is literal. */
export type UrlValue = string | TemplateSource;

/** Where a reference sits: it decides the types the reference accepts. */
export type ReferenceSlot =
  'fill' | 'template' | 'url' | 'text' | 'number' | 'date' | 'boolean';

export const ACCEPTED_TYPES: Readonly<
  Record<ReferenceSlot, readonly InputType[]>
> = {
  fill: ['string', 'number', 'date'],
  template: ['string', 'number', 'date'],
  url: ['string', 'number', 'date'],
  text: ['string'],
  number: ['number'],
  date: ['date'],
  boolean: ['boolean'],
};

export function findInput(
  declarations: readonly InputDeclaration[],
  name: string,
): InputDeclaration | undefined {
  return declarations.find((declaration) => declaration.name === name);
}

/** Whether an input's value must never be shown, logged or passed in argv. */
export function isSensitiveInput(declaration: InputDeclaration): boolean {
  return declaration.type === 'string' && declaration.isSensitive === true;
}
