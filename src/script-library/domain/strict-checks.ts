import {
  isFields,
  isText,
  problem,
  targetProblem,
  type Fields,
  type StrictProblem,
} from './strict-targets.ts';

export const PAGE_ID = /^page\d+$/u;

export type Check = (step: Fields, path: string) => StrictProblem | null;

const isHttp = (value: string): boolean => /^https?:\/\/[^\s]+$/iu.test(value);

export function url(key: string, isBlankAllowed = false): Check {
  return (step, path) => {
    const value = step[key];
    if (typeof value !== 'string') {
      return isFields(value) ? null : problem(`${path}.${key}`, 'must be text');
    }
    const isAllowed =
      isHttp(value) || (isBlankAllowed && value === 'about:blank');
    return isAllowed && isText(value)
      ? null
      : problem(
          `${path}.${key}`,
          'must be a URL; only http and https are allowed',
        );
  };
}

export function oneOf(key: string, allowed: readonly string[]): Check {
  return (step, path) =>
    allowed.includes(step[key] as string)
      ? null
      : problem(`${path}.${key}`, `must be one of ${allowed.join(', ')}`);
}

export function ofType(
  key: string,
  type: 'boolean' | 'number',
  what: string,
): Check {
  return (step, path) => {
    const value = step[key];
    const isRight =
      typeof value === type && (type !== 'number' || Number.isFinite(value));
    return isRight ? null : problem(`${path}.${key}`, `must be ${what}`);
  };
}

export function textList(key: string, allowed?: readonly string[]): Check {
  return (step, path) => {
    const value = step[key];
    const isList =
      Array.isArray(value) &&
      value.every(
        (item) =>
          isText(item) && (allowed === undefined || allowed.includes(item)),
      );
    return isList ? null : problem(`${path}.${key}`, 'must be a list of text');
  };
}

export function textOf(key: string, minLength = 0): Check {
  return (step, path) =>
    isText(step[key], minLength)
      ? null
      : problem(
          `${path}.${key}`,
          minLength > 0 ? 'must be non-empty text' : 'must be text',
        );
}

export function object(key: string): Check {
  return (step, path) =>
    isFields(step[key]) ? null : problem(`${path}.${key}`, 'must be an object');
}

export function nullableObject(key: string): Check {
  return (step, path) => (step[key] === null ? null : object(key)(step, path));
}

export function list(key: string): Check {
  return (step, path) =>
    Array.isArray(step[key])
      ? null
      : problem(`${path}.${key}`, 'must be a list');
}

export function target(key: string, isNullable = false): Check {
  return (step, path) =>
    isNullable && step[key] === null
      ? null
      : targetProblem(step[key], `${path}.${key}`);
}

export function valueText(key: string): Check {
  return (step, path) =>
    typeof step[key] === 'string' && !isText(step[key])
      ? problem(`${path}.${key}`, 'must be shorter text')
      : null;
}

export function ordinal(key: string): Check {
  return (step, path) => {
    const value = step[key];
    const isOrdinal =
      typeof value === 'number' && Number.isInteger(value) && value >= 1;
    return isOrdinal
      ? null
      : problem(`${path}.${key}`, 'must be a whole number from 1');
  };
}

export function nullableOneOf(key: string, allowed: readonly string[]): Check {
  return (step, path) =>
    step[key] === null ? null : oneOf(key, allowed)(step, path);
}

export function nullableText(key: string): Check {
  return (step, path) => (step[key] === null ? null : textOf(key)(step, path));
}

export function opener(step: Fields, path: string): StrictProblem | null {
  const value = step['openerPageId'];
  const isPage = typeof value === 'string' && PAGE_ID.test(value);
  return value === null || isPage
    ? null
    : problem(`${path}.openerPageId`, 'must be null or a page id like page1');
}

export function steps(key: string): Check {
  return (step, path) =>
    Array.isArray(step[key])
      ? null
      : problem(`${path}.${key}`, 'must be a list of steps');
}

export function checks(...list: readonly Check[]): readonly Check[] {
  return list;
}
