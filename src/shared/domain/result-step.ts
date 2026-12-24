import type { Condition, DateFormat } from './condition.ts';
import type { Target } from './locator.ts';
import { INPUT_NAME_PATTERN } from './recording-inputs.ts';

export const RESULT_NAME_PATTERN = INPUT_NAME_PATTERN;
export const MAX_RESULTS = 20;
export const MAX_TRANSFORMS = 4;
export const MAX_LIST_ITEMS = 100;
export const MAX_CURRENCY_SYMBOLS = 8;
export const MAX_GROUP_INDEX = 9;

export const DECIMAL_MARKS = ['.', ','] as const;
export const GROUP_MARKS = ['.', ',', ' ', "'", ''] as const;
export const RESULT_TYPES = [
  'string',
  'number',
  'boolean',
  'money',
  'date',
] as const;
export const EXTRACT_SOURCE_KINDS = [
  'text',
  'value',
  'attribute',
  'count',
  'exists',
] as const;
export const TRANSFORM_KINDS = [
  'trim',
  'collapse-whitespace',
  'lowercase',
  'match',
  'number',
  'money',
  'boolean',
  'date',
] as const;

export type ResultType = (typeof RESULT_TYPES)[number];
export type IsoCurrency = string;

export interface NumberLocale {
  readonly decimal: (typeof DECIMAL_MARKS)[number];
  readonly group: (typeof GROUP_MARKS)[number];
}

export type ExtractSource =
  | { readonly kind: 'text' | 'value' | 'count' | 'exists' }
  | { readonly kind: 'attribute'; readonly name: string };

export type Transform =
  | { readonly kind: 'trim' | 'collapse-whitespace' | 'lowercase' | 'boolean' }
  | {
      readonly kind: 'match';
      readonly pattern: string;
      readonly group: number;
    }
  | ({ readonly kind: 'number' } & NumberLocale)
  | ({
      readonly kind: 'money';
      readonly currency?: IsoCurrency;
      readonly symbols?: Readonly<Record<string, IsoCurrency>>;
    } & NumberLocale)
  | { readonly kind: 'date'; readonly formats: readonly DateFormat[] };

export interface AssertStepFields {
  readonly name: string;
  readonly condition: Condition;
  readonly onFalse: 'continue' | 'stop';
}

export interface ExtractStepFields {
  readonly name: string;
  readonly target: Target;
  readonly source: ExtractSource;
  readonly multiple: { readonly maxItems: number } | null;
  readonly transforms: readonly Transform[];
  readonly type: ResultType;
  readonly isRequired: boolean;
  readonly windowMs: number;
}
