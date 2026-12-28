import { RESULT_TYPES } from '../../shared/domain/result-step.ts';
import {
  isFields,
  missingKey,
  problem,
  unknownKey,
  type Fields,
  type StrictProblem,
} from './strict-targets.ts';
import {
  PAGE_ID,
  checks,
  nullableOneOf,
  list,
  nullableObject,
  nullableText,
  object,
  ofType,
  oneOf,
  opener,
  ordinal,
  steps,
  target,
  textList,
  textOf,
  url,
  valueText,
  type Check,
} from './strict-checks.ts';

export type { StrictProblem } from './strict-targets.ts';

export const MAX_PROBLEMS = 20;
const FIRST_PAGE = 'page1';
const BASE_KEYS = ['index', 'kind', 'offsetMs', 'pageId'];
const MODIFIERS = ['Alt', 'Control', 'Meta', 'Shift'];
interface StepSpec {
  readonly keys: readonly string[];
  readonly optionalKeys?: readonly string[];
  readonly checks: readonly Check[];
}

/** Per kind: the fields it adds to the common four, and how to check them. */
const KINDS: Readonly<Record<string, StepSpec>> = {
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
    keys: [
      'dialogType',
      'message',
      'defaultValue',
      'ordinal',
      'action',
      'promptText',
    ],
    checks: checks(
      oneOf('dialogType', ['alert', 'confirm', 'prompt', 'beforeunload']),
      textOf('message'),
      textOf('defaultValue'),
      ordinal('ordinal'),
      nullableOneOf('action', ['accept', 'dismiss']),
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
    keys: ['until', 'retryWhen', 'maxIterations', 'ifExhausted', 'body'],
    optionalKeys: ['retryWhen'],
    checks: checks(
      object('until'),
      ofType('maxIterations', 'number', 'a number'),
      oneOf('ifExhausted', ['fail', 'continue']),
      steps('body'),
    ),
  },
  assert: {
    keys: ['name', 'condition', 'onFalse'],
    checks: checks(
      textOf('name', 1),
      object('condition'),
      oneOf('onFalse', ['continue', 'stop']),
    ),
  },
  extract: {
    keys: [
      'name',
      'target',
      'source',
      'multiple',
      'transforms',
      'type',
      'isRequired',
      'windowMs',
    ],
    optionalKeys: ['isRequired', 'windowMs'],
    checks: checks(
      textOf('name', 1),
      target('target'),
      object('source'),
      nullableObject('multiple'),
      list('transforms'),
      oneOf('type', RESULT_TYPES),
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
  const required = known.filter(
    (key) => key !== 'index' && !spec.optionalKeys?.includes(key),
  );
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
