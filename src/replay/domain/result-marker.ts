import {
  MAX_RESULT_STRING_LENGTH,
  RESULT_ERROR_CODES,
  STATUSES_BY_KIND,
  type ResultRecord,
  type ResultStatus,
} from '../../shared/domain/result-record.ts';
import {
  MAX_LIST_ITEMS,
  RESULT_NAME_PATTERN,
  RESULT_TYPES,
  type ResultType,
} from '../../shared/domain/result-step.ts';

type Raw = Readonly<Record<string, unknown>>;
type Check = (value: unknown) => boolean;

const CURRENCY = /^[A-Z]{3}$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const MAX_MESSAGE_LENGTH = 200;
const VALUED_STATUSES: ReadonlySet<ResultStatus> = new Set([
  'ok',
  'passed',
  'false',
]);

const isShortText = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_RESULT_STRING_LENGTH;

function isMoney(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const { amount, currency, ...rest } = value as Raw;
  if (Object.keys(rest).length > 0) return false;
  return (
    Number.isFinite(amount) &&
    typeof currency === 'string' &&
    CURRENCY.test(currency)
  );
}

const SCALAR_CHECKS: Readonly<Record<ResultType, Check>> = {
  string: isShortText,
  number: Number.isFinite,
  boolean: (value) => typeof value === 'boolean',
  money: isMoney,
  date: (value) => typeof value === 'string' && DATE.test(value),
};

function isValueOf(type: ResultType, value: unknown): boolean {
  const check = SCALAR_CHECKS[type];
  if (!Array.isArray(value)) return check(value);
  return value.length <= MAX_LIST_ITEMS && value.every((item) => check(item));
}

const isStepNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

function readIdentity(
  raw: Raw,
): Pick<ResultRecord, 'name' | 'kind' | 'step' | 'type' | 'status'> | null {
  const { name, kind, step, type, status } = raw;
  if (typeof name !== 'string' || !RESULT_NAME_PATTERN.test(name)) return null;
  if (kind !== 'assert' && kind !== 'extract') return null;
  if (!isStepNumber(step)) return null;
  const knownType = RESULT_TYPES.find((each) => each === type);
  const knownStatus = STATUSES_BY_KIND[kind].find((each) => each === status);
  if (knownType === undefined || knownStatus === undefined) return null;
  if (kind === 'assert' && knownType !== 'boolean') return null;
  return {
    name,
    kind,
    step,
    type: knownType,
    status: knownStatus,
  };
}

function readFailure(
  raw: Raw,
  status: ResultStatus,
): Pick<ResultRecord, 'code' | 'message'> | null {
  if (status !== 'error') return {};
  const code = RESULT_ERROR_CODES.find((each) => each === raw['code']);
  const message = raw['message'];
  if (code === undefined || typeof message !== 'string') return null;
  return message.length > MAX_MESSAGE_LENGTH ? null : { code, message };
}

/** A `::result` payload with every field checked; anything else is `null`. */
export function readResultRecord(raw: Raw): ResultRecord | null {
  const identity = readIdentity(raw);
  if (identity === null) return null;
  const failure = readFailure(raw, identity.status);
  if (failure === null) return null;
  const value = raw['value'];
  const isValued = VALUED_STATUSES.has(identity.status);
  if (isValued ? !isValueOf(identity.type, value) : value !== null) {
    return null;
  }
  return {
    ...identity,
    value: value as ResultRecord['value'],
    ...failure,
  };
}
