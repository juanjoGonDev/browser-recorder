// Conditions at replay time: a bounded observation of the page that tells
// expected absence (false) from a technical error (thrown). Plain JavaScript
// inside a raw string, like every prelude: no backticks and no dollar-brace.
export const conditionPrelude = String.raw`const CONDITION_POLL_MS = 100;
const CONDITION_READ_TIMEOUT_MS = 1000;
const MAX_READ_LENGTH = 2000;
const PATTERN_TIMEOUT_MS = 100;
const DAY_MS = 86400000;
const MONTH_NAMES = [
  ['january', 'enero'], ['february', 'febrero'], ['march', 'marzo'], ['april', 'abril'],
  ['may', 'mayo'], ['june', 'junio'], ['july', 'julio'], ['august', 'agosto'],
  ['september', 'septiembre', 'setiembre'], ['october', 'octubre'], ['november', 'noviembre'], ['december', 'diciembre'],
];

class ConditionError extends Error {}

// The first number in the text. With both marks the last one is the decimal
// mark; one mark repeated groups; a single mark before exactly three digits of
// a non-zero integer groups (1.234, 1,234), otherwise it is decimal (1,5).
function parseLocaleNumber(text) {
  const match = /[-+]?\d+(?:[\s\u00a0.,]\d+)*/u.exec(text);
  if (match === null) return Number.NaN;
  const token = match[0].replace(/[\s\u00a0]/gu, '');
  const lastDot = token.lastIndexOf('.');
  const lastComma = token.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? '.' : ',';
    return Number(token.split(decimal === '.' ? ',' : '.').join('').replace(decimal, '.'));
  }
  return parseOneMark(token, lastDot >= 0 ? '.' : ',');
}

function parseOneMark(token, mark) {
  const parts = token.split(mark);
  if (parts.length === 1) return Number(token);
  const isGrouping = parts.length > 2 || (parts[1].length === 3 && !/^[-+]?0$/u.test(parts[0]));
  return Number(isGrouping ? parts.join('') : parts.join('.'));
}

function dayOf(year, month, day) {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const isReal = date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  return isReal ? date.getTime() / DAY_MS : null;
}

function monthOf(word) {
  const name = word.toLowerCase().replace(/\.$/u, '');
  const index = MONTH_NAMES.findIndex((names) =>
    names.some((full) => full === name || (name.length >= 3 && full.startsWith(name))),
  );
  return index < 0 ? null : index + 1;
}

function firstDay(pattern, text, toDay) {
  for (const match of text.matchAll(pattern)) {
    const day = toDay(match);
    if (day !== null) return day;
  }
  return null;
}

const ISO_DAY = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/gu;
const SLASH_DAY = /(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/gu;
const NAMED_DAY = /(?<!\d)(\d{1,2})\s+(?:de\s+)?(\p{L}+\.?)\s+(?:de\s+)?(\d{4})(?!\d)/giu;
const DATE_READERS = {
  'iso': (text) => firstDay(ISO_DAY, text, (m) => dayOf(m[1], m[2], m[3])),
  'yyyy-MM-dd': (text) => firstDay(ISO_DAY, text, (m) => dayOf(m[1], m[2], m[3])),
  'dd/MM/yyyy': (text) => firstDay(SLASH_DAY, text, (m) => dayOf(m[3], m[2], m[1])),
  'MM/dd/yyyy': (text) => firstDay(SLASH_DAY, text, (m) => dayOf(m[3], m[1], m[2])),
  'd MMMM yyyy': (text) => firstDay(NAMED_DAY, text, (m) => {
    const month = monthOf(m[2]);
    return month === null ? null : dayOf(m[3], month, m[1]);
  }),
};

function parseDay(text, formats) {
  for (const format of formats) {
    const day = DATE_READERS[format](text);
    if (day !== null) return day;
  }
  return null;
}

// BROWSER_RECORDER_TODAY pins today, so a run is reproducible; otherwise it is
// the local calendar day of the machine that replays.
function todayOf(env, now) {
  const pinned = env.BROWSER_RECORDER_TODAY;
  if (pinned === undefined || pinned === '') {
    return dayOf(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(pinned);
  const day = match === null ? null : dayOf(match[1], match[2], match[3]);
  if (day === null) throw new ConditionError('BROWSER_RECORDER_TODAY must be a day written yyyy-MM-dd');
  return day;
}

function resolveDay(reference, today) {
  if (reference.kind === 'relative') return today + reference.days;
  const [year, month, day] = reference.date.split('-');
  return dayOf(year, month, day);
}

const DAY_RANGES = {
  'before': (day, at) => day < at,
  'on-or-before': (day, at) => day <= at,
  'on': (day, at) => day === at,
  'on-or-after': (day, at) => day >= at,
  'after': (day, at) => day > at,
};

function isInRange(day, range, today) {
  if (day === null) return false;
  if (range.kind !== 'between') return DAY_RANGES[range.kind](day, resolveDay(range.date, today));
  return day >= resolveDay(range.from, today) && day <= resolveDay(range.to, today);
}

function normalizeText(text, isCaseSensitive) {
  const collapsed = text.replace(/\s+/gu, ' ').trim();
  return isCaseSensitive ? collapsed : collapsed.toLowerCase();
}

let patternRunner = null;

// A pattern runs in a context of its own with a time limit, the one way to
// stop a regular expression that backtracks without end: the shape check at
// load is only a first filter. Running out of time fails the run.
function testPattern(actual, pattern, flags) {
  patternRunner ??= { context: vm.createContext({}), script: new vm.Script('new RegExp(pattern, flags).test(actual)') };
  Object.assign(patternRunner.context, { actual, pattern, flags });
  try {
    return patternRunner.script.runInContext(patternRunner.context, { timeout: PATTERN_TIMEOUT_MS });
  } catch (error) {
    if (error?.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw error;
    throw new ConditionError('The pattern ' + JSON.stringify(pattern) + ' took longer than ' + PATTERN_TIMEOUT_MS + ' ms');
  }
}

function matchesText(actual, match) {
  const { operator, text, isCaseSensitive } = match;
  if (actual === null) return false;
  if (operator === 'matches') return testPattern(actual, text, isCaseSensitive ? 'u' : 'iu');
  const seen = normalizeText(actual, isCaseSensitive);
  const wanted = normalizeText(text, isCaseSensitive);
  return operator === 'equals' ? seen === wanted : seen.includes(wanted);
}

const COMPARE = {
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '=': (a, b) => a === b,
  '>=': (a, b) => a >= b,
  '>': (a, b) => a > b,
};

function compareNumbers(actual, comparison, expected) {
  return actual !== null && COMPARE[comparison](actual, expected);
}

// One element or none: a target that matches several is ambiguous, and an
// ambiguous condition is an error, never false.
async function isPresent(locator) {
  const count = await locator.count();
  if (count > 1) throw new ConditionError('The condition target matches ' + count + ' elements, not one');
  return count === 1;
}

async function readSource(locator, source) {
  if (!(await isPresent(locator))) return null;
  const options = { timeout: CONDITION_READ_TIMEOUT_MS };
  if (source.kind === 'value') return (await locator.inputValue(options)).slice(0, MAX_READ_LENGTH);
  if (source.kind === 'text') return (await locator.innerText(options)).slice(0, MAX_READ_LENGTH);
  const value = await locator.getAttribute(source.name, options);
  return value === null ? null : value.slice(0, MAX_READ_LENGTH);
}

async function readState(locator, state) {
  const isThere = await isPresent(locator);
  if (state === 'exists') return isThere;
  if (state === 'hidden') return !isThere || !(await locator.isVisible());
  if (!isThere) return false;
  if (state === 'visible') return locator.isVisible();
  return (await locator.isEnabled()) === (state === 'enabled');
}

// A present value that cannot be read is retried inside the window and is an
// error at its end: it is not the absence the condition waits for.
function readable(value, what, check) {
  if (value !== null || !check.isFinal) return value;
  throw new ConditionError('Could not read ' + what + ' from the condition target');
}

function createProbe(page, check) {
  return {
    url: () => page.url(),
    count: (locator) => locator.count(),
    state: readState,
    read: readSource,
    async number(locator, source) {
      const text = await readSource(locator, source);
      if (text === null) return null;
      const number = parseLocaleNumber(text);
      return readable(Number.isNaN(number) ? null : number, 'a number', check);
    },
    async date(locator, source, formats) {
      const text = await readSource(locator, source);
      return text === null ? null : readable(parseDay(text, formats), 'a date', check);
    },
    text: matchesText,
    compare: compareNumbers,
    inRange: (day, range) => isInRange(day, range, check.today),
  };
}

async function evaluateOnce(evaluate, page, check) {
  try {
    return Boolean(await evaluate(createProbe(page, check)));
  } catch (error) {
    if (check.isFinal || error instanceof ConditionError) throw error;
    return false;
  }
}

// True as soon as the predicate holds; false only when it never held in the
// window. The last evaluation runs at or after the end, so 0 is one check.
async function observeCondition(spec, evaluate, options) {
  const { page, windowMs } = spec;
  if (page.isClosed()) throw new ConditionError('The tab of the condition is closed');
  await page.waitForLoadState('domcontentloaded', { timeout: DEFAULT_WAIT_MS });
  const today = todayOf(options.env, new Date());
  const deadline = performance.now() + windowMs;
  for (;;) {
    if (page.isClosed()) throw new ConditionError('The tab of the condition is closed');
    const isFinal = performance.now() >= deadline;
    if (await evaluateOnce(evaluate, page, { isFinal, today })) return true;
    if (isFinal) return false;
    await options.sleep(Math.max(1, Math.min(CONDITION_POLL_MS, deadline - performance.now())));
  }
}

// Expectations of skipped steps stay in their queue: each answer drops them
// first, so a dialog or a file chooser only meets the path that runs.
function nextLive(queue, skipped) {
  while (queue.length > 0 && skipped.has(queue[0].index)) queue.shift();
  return queue.shift();
}

function createConditions(options) {
  const skip = (range) => {
    if (range === null) return;
    for (let index = range[0]; index <= range[1]; index += 1) options.skipped.add(index);
    options.print('::skip ' + range[0] + ' ' + range[1]);
  };
  return {
    async decide(spec, evaluate) {
      const startedAt = performance.now();
      try {
        const isTrue = await options.guard(observeCondition(spec, evaluate, options));
        skip(isTrue ? spec.else : spec.then);
        return isTrue;
      } finally {
        options.pause(performance.now() - startedAt);
      }
    },
  };
}
`;
