import type { ResultType } from './result-step.ts';

export const MAX_RESULT_STRING_LENGTH = 2000;
export const MAX_RESULTS_JSON_BYTES = 16_384;

export const RESULT_ERROR_CODES = [
  'parse-failed',
  'ambiguous-currency',
  'ambiguous-locator',
  'sensitive-source',
  'limit-exceeded',
  'page-closed',
  'missing-subject',
  'not-found',
] as const;
export type ResultErrorCode = (typeof RESULT_ERROR_CODES)[number];

export const STATUSES_BY_KIND = {
  assert: ['passed', 'false', 'error', 'skipped'],
  extract: ['ok', 'missing', 'not-found', 'error', 'skipped'],
} as const;
export type ResultStatus =
  (typeof STATUSES_BY_KIND)[keyof typeof STATUSES_BY_KIND][number];

export interface Money {
  readonly amount: number;
  readonly currency: string;
}
export type ScalarValue = string | number | boolean | Money;
export type ResultValue = ScalarValue | readonly ScalarValue[] | null;

/** One settled result, as the script reports it and the run log keeps it. */
export interface ResultRecord {
  readonly name: string;
  readonly kind: keyof typeof STATUSES_BY_KIND;
  readonly step: number;
  readonly type: ResultType;
  readonly status: ResultStatus;
  readonly value: ResultValue;
  readonly code?: ResultErrorCode;
  readonly message?: string;
}
