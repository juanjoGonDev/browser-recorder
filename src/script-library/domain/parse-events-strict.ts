import {
  isFields,
  isText,
  missingKey,
  problem,
  targetProblem,
  unknownKey,
  type Fields,
  type StrictProblem,
} from './strict-targets.ts';

export type { StrictProblem } from './strict-targets.ts';

export const MAX_PROBLEMS = 20;
const FIRST_PAGE = 'page1';
const PAGE_ID = /^page\d+$/u;
const BASE_KEYS = ['index', 'kind', 'offsetMs', 'pageId'];
const MODIFIERS = ['Alt', 'Control', 'Meta', 'Shift'];

type Check = (step: Fields, path: string) => StrictProblem | null;

const isHttp = (value: string): boolean => /^https?:\/\/[^\s]+$/iu.test(value);

function url(key: string, isBlankAllowed = false): Check {
  return (step, path) => {
    const value = step[key];
    if (typeof value !== 'string') {
      // A value source is the loader's to read.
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

function oneOf(key: string, allowed: readonly string[]): Check {
  return (step, path) =>
    allowed.includes(step[key] as string)
      ? null
      : problem(`${path}.${key}`, `must be one of ${allowed.join(', ')}`);
}

function ofType(key: string, type: 'boolean' | 'number', what: string): Check {
  return (step, path) => {
    const value = step[key];
    const isRight =
      typeof value === type && (type !== 'number' || Number.isFinite(value));
    return isRight ? null : problem(`${path}.${key}`, `must be ${what}`);
  };
}

function textList(key: string, allowed?: readonly string[]): Check {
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

function textOf(key: string, minLength = 0): Check {
  return (step, path) =>
    isText(step[key], minLength)
      ? null
      : problem(
          `${path}.${key}`,
          minLength > 0 ? 'must be non-empty text' : 'must be text',
        );
}

function object(key: string): Check {
  return (step, path) =>
    isFields(step[key]) ? null : problem(`${path}.${key}`, 'must be an object');
}

function target(key: string, isNullable = false): Check {
  return (step, path) =>
    isNullable && step[key] === null
      ? null
      : targetProblem(step[key], `${path}.${key}`);
}

function valueText(key: string): Check {
  return (step, path) =>
    typeof step[key] === 'string' && !isText(step[key])
      ? problem(`${path}.${key}`, 'must be shorter text')
      : null;
}

function nullableText(key: string): Check {
  return (step, path) => (step[key] === null ? null : textOf(key)(step, path));
}

function opener(step: Fields, path: string): StrictProblem | null {
  const value = step['openerPageId'];
  const isPage = typeof value === 'string' && PAGE_ID.test(value);
  return value === null || isPage
    ? null
    : problem(`${path}.openerPageId`, 'must be null or a page id like page1');
}

function steps(key: string): Check {
  return (step, path) =>
    Array.isArray(step[key])
      ? null
      : problem(`${path}.${key}`, 'must be a list of steps');
}

function checks(...list: readonly Check[]): readonly Check[] {
  return list;
}

/** Per kind: the fields it adds to the common four, and how to check them. */
const KINDS: Readonly<
  Record<string, { keys: readonly string[]; checks: readonly Check[] }>
> = {
  goto: { keys: ['url'], checks: checks(url('url')) },
  'wait-for-url': { keys: ['url'], checks: checks(url('url')) },
  reload: { keys: [], checks: [] },
  'go-back': { keys: [], checks: [] },
  'go-forward': { keys: [], checks: [] },
  'page-closed': { keys: [], checks: [] },
  click: {
    keys: ['target', 'button', 'modifiers'],
    checks: checks(
      target('target'),
      oneOf('button', ['left', 'middle', 'right']),
      textList('modifiers', MODIFIERS),
    ),
  },
  dblclick: {
    keys: ['target', 'modifiers'],
    checks: checks(target('target'), textList('modifiers', MODIFIERS)),
  },
  hover: { keys: ['target'], checks: checks(target('target')) },
  check: {
    keys: ['target', 'checked'],
    checks: checks(
      target('target'),
      ofType('checked', 'boolean', 'true or false'),
    ),
  },
  fill: {
    keys: ['target', 'value', 'isSensitive'],
    checks: checks(
      target('target'),
      valueText('value'),
      ofType('isSensitive', 'boolean', 'true or false'),
    ),
  },
  'select-option': {
    keys: ['target', 'values'],
    checks: checks(target('target'), textList('values')),
  },
  press: {
    keys: ['target', 'key'],
    checks: checks(target('target', true), textOf('key', 1)),
  },
  scroll: {
    keys: ['target', 'x', 'y'],
    checks: checks(
      target('target', true),
      ofType('x', 'number', 'a number'),
      ofType('y', 'number', 'a number'),
    ),
  },
  'drag-and-drop': {
    keys: ['source', 'target'],
    checks: checks(target('source'), target('target')),
  },
  'set-input-files': {
    keys: ['fileNames'],
    checks: checks(textList('fileNames')),
  },
  dialog: {
    keys: ['dialogType', 'message', 'action', 'promptText'],
    checks: checks(
      oneOf('dialogType', ['alert', 'confirm', 'prompt', 'beforeunload']),
      textOf('message'),
      oneOf('action', ['accept', 'dismiss']),
      nullableText('promptText'),
    ),
  },
  'page-opened': {
    keys: ['openerPageId', 'cause', 'url'],
    checks: checks(
      opener,
      oneOf('cause', ['action', 'user']),
      url('url', true),
    ),
  },
  if: {
    keys: ['condition', 'then', 'else'],
    checks: checks(object('condition'), steps('then'), steps('else')),
  },
  'pick-first': {
    keys: ['target', 'where', 'action', 'windowMs', 'maxCandidates', 'ifNone'],
    checks: checks(
      target('target'),
      object('where'),
      object('action'),
      ofType('windowMs', 'number', 'a number'),
      ofType('maxCandidates', 'number', 'a number'),
      oneOf('ifNone', ['fail', 'skip']),
    ),
  },
  repeat: {
    keys: ['until', 'maxIterations', 'ifExhausted', 'body'],
    checks: checks(
      object('until'),
      ofType('maxIterations', 'number', 'a number'),
      oneOf('ifExhausted', ['fail', 'continue']),
      steps('body'),
    ),
  },
};

function commonProblem(
  step: Fields,
  path: string,
  openPages: ReadonlySet<string>,
): StrictProblem | null {
  const { offsetMs, pageId } = step;
  if (
    typeof offsetMs !== 'number' ||
    !Number.isInteger(offsetMs) ||
    offsetMs < 0
  ) {
    return problem(
      `${path}.offsetMs`,
      'must be a whole number of milliseconds from 0',
    );
  }
  if (typeof pageId !== 'string' || !PAGE_ID.test(pageId)) {
    return problem(`${path}.pageId`, 'must be a page id like page1');
  }
  const isOpening = step['kind'] === 'page-opened';
  if (!isOpening && !openPages.has(pageId)) {
    return problem(
      `${path}.pageId`,
      'must be page1 or a page opened by an earlier step',
    );
  }
  return null;
}

function stepProblem(
  step: Fields,
  path: string,
  openPages: ReadonlySet<string>,
): StrictProblem | null {
  const kind = step['kind'];
  const spec = typeof kind === 'string' ? KINDS[kind] : undefined;
  if (spec === undefined)
    return problem(`${path}.kind`, 'is not a known step kind');
  const known = [...BASE_KEYS, ...spec.keys];
  const required = known.filter((key) => key !== 'index');
  const issue =
    unknownKey(step, known, { path, what: `a ${String(kind)} step` }) ??
    missingKey(step, required, path) ??
    commonProblem(step, path, openPages);
  if (issue !== null) return issue;
  for (const check of spec.checks) {
    const found = check(step, path);
    if (found !== null) return found;
  }
  return null;
}

const BRANCHES: Readonly<Record<string, readonly string[]>> = {
  if: ['then', 'else'],
  repeat: ['body'],
};

interface Walk {
  readonly problems: StrictProblem[];
  readonly openPages: Set<string>;
}

function walkSteps(list: readonly unknown[], path: string, walk: Walk): void {
  list.forEach((step: unknown, index) => {
    if (walk.problems.length >= MAX_PROBLEMS) return;
    walkStep(step, `${path}[${String(index)}]`, walk);
  });
}

function walkStep(step: unknown, path: string, walk: Walk): void {
  if (!isFields(step)) {
    walk.problems.push(problem(path, 'must be an object'));
    return;
  }
  const found = stepProblem(step, path, walk.openPages);
  if (found !== null) walk.problems.push(found);
  if (step['kind'] === 'page-opened' && typeof step['pageId'] === 'string') {
    walk.openPages.add(step['pageId']);
  }
  for (const branch of BRANCHES[String(step['kind'])] ?? []) {
    const nested = step[branch];
    if (Array.isArray(nested)) walkSteps(nested, `${path}.${branch}`, walk);
  }
}

/**
 * The strict check of a step tree a client wrote: only the keys the recorder
 * and the editor produce, in the shapes they produce them. One problem per
 * step and at most `MAX_PROBLEMS`; the loader's own parser still judges the
 * whole recording afterwards.
 */
export function parseEventsStrict(events: unknown): readonly StrictProblem[] {
  if (!Array.isArray(events))
    return [problem('events', 'must be a list of steps')];
  const walk: Walk = { problems: [], openPages: new Set([FIRST_PAGE]) };
  walkSteps(events, 'events', walk);
  return walk.problems.slice(0, MAX_PROBLEMS);
}
