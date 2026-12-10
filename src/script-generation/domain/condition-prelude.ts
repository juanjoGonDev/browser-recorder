// Conditions at replay time: a bounded observation of the page that tells
// expected absence (false) from a technical error (thrown). Plain JavaScript
// inside a raw string, like every prelude: no backticks and no dollar-brace.
export const conditionPrelude = String.raw`const CONDITION_POLL_MS = 100;
const CONDITION_READ_TIMEOUT_MS = 1000;
const MIN_READ_TIMEOUT_MS = 250;
const MAX_READ_LENGTH = 2000;
const PATTERN_TIMEOUT_MS = 100;
const DAY_MS = 86400000;
const MONTH_NAMES = [
  ['january', 'enero'], ['february', 'febrero'], ['march', 'marzo'], ['april', 'abril'],
  ['may', 'mayo'], ['june', 'junio'], ['july', 'julio'], ['august', 'agosto'],
  ['september', 'septiembre', 'setiembre'], ['october', 'octubre'], ['november', 'noviembre'], ['december', 'diciembre'],
];

class ConditionError extends Error {}

// The first number in the text, as shared/domain/condition.ts reads it: a tab
// or a newline ends the number, a space, no-break space, narrow no-break space
// or thin space groups digits. With both marks the last one is the decimal
// mark; one mark repeated groups; a single mark before exactly three digits of
// a non-zero integer groups (1.234, 1,234), otherwise it is decimal (1,5).
function parseLocaleNumber(text) {
  const match = /[-+\u2212]?\d+(?:[ \u00a0\u202f\u2009.,]\d+)*/u.exec(text);
  if (match === null) return Number.NaN;
  const token = match[0].replace(/\u2212/gu, '-').replace(/[ \u00a0\u202f\u2009]/gu, '');
  const [lastDot, lastComma] = [token.lastIndexOf('.'), token.lastIndexOf(',')];
  let number = Number(token);
  if (lastDot >= 0 && lastComma >= 0) {
    const decimal = lastDot > lastComma ? '.' : ',';
    number = Number(token.split(decimal === '.' ? ',' : '.').join('').replace(decimal, '.'));
  } else if (lastDot >= 0 || lastComma >= 0) {
    number = parseOneMark(token, lastDot >= 0 ? '.' : ',');
  }
  return Number.isFinite(number) ? number : Number.NaN;
}

function parseOneMark(token, mark) {
  const parts = token.split(mark);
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
const ISO_ZONED_DAY = /(?<!\d)(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}(?::?\d{2})?)?)?(?!\d)/gu;
const SLASH_DAY = /(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/gu;
const NAMED_DAY = /(?<!\d)(\d{1,2})\s+(?:de\s+)?(\p{L}+\.?)\s+(?:de\s+)?(\d{4})(?!\d)/giu;
// A date-time with a zone names the instant, so the day is the one the replay
// machine sees at that instant; a date or a date-time without a zone keeps the
// day it is written with.
function isoDay(match) {
  const [, date, time, seconds = '00', zone] = match;
  const [year, month, day] = date.split('-');
  if (zone === undefined) return dayOf(year, month, day);
  const offset = zone.replace(/^([+-]\d{2}):?(\d{2})?$/u, (_, hours, minutes = '00') => hours + ':' + minutes);
  const instant = new Date(date + 'T' + time + ':' + seconds + offset);
  if (Number.isNaN(instant.getTime())) return null;
  return dayOf(instant.getFullYear(), instant.getMonth() + 1, instant.getDate());
}

const DATE_READERS = {
  'iso': (text) => firstDay(ISO_ZONED_DAY, text, isoDay),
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

// A check holds or fails, or stays pending while the window runs.
const HOLDS = 'holds';
const FAILS = 'fails';
const PENDING = 'pending';

// A value that is there but cannot be read yet: it is neither true nor false.
function unreadable(what) {
  return { unreadable: what };
}

function isUnreadable(value) {
  return value !== null && typeof value === 'object';
}

// One element or none: a target that matches several is ambiguous, and an
// ambiguous condition is an error, never false.
async function isPresent(locator) {
  const count = await locator.count();
  if (count > 1) throw new ConditionError('The condition target matches ' + count + ' elements, not one');
  return count === 1;
}

async function readSource(locator, source, timeout) {
  if (!(await isPresent(locator))) return null;
  const options = { timeout };
  if (source.kind === 'value') return (await locator.inputValue(options)).slice(0, MAX_READ_LENGTH);
  if (source.kind === 'text') return (await locator.innerText(options)).slice(0, MAX_READ_LENGTH);
  const value = await locator.getAttribute(source.name, options);
  return value === null ? null : value.slice(0, MAX_READ_LENGTH);
}

async function readState(locator, state, timeout) {
  const isThere = await isPresent(locator);
  if (state === 'exists') return isThere;
  if (state === 'hidden') return !isThere || !(await locator.isVisible());
  if (!isThere) return false;
  if (state === 'visible') return locator.isVisible();
  return (await locator.isEnabled({ timeout })) === (state === 'enabled');
}

async function readNumber(locator, source, timeout) {
  const text = await readSource(locator, source, timeout);
  if (text === null) return null;
  const number = parseLocaleNumber(text);
  return Number.isNaN(number) ? unreadable('a number') : number;
}

async function readDate(locator, source, { formats, timeout }) {
  const text = await readSource(locator, source, timeout);
  if (text === null) return null;
  const day = parseDay(text, formats);
  return day === null ? unreadable('a date') : day;
}

// Before the window ends a check only ever holds: one that fails or cannot be
// read yet stays pending, and an unreadable value at the end fails the run.
function resolveCheck(value, check) {
  if (isUnreadable(value)) {
    if (check.isFinal) throw new ConditionError('Could not read ' + value.unreadable + ' from the condition target');
    return PENDING;
  }
  if (value === true) return HOLDS;
  return check.isFinal ? FAILS : PENDING;
}

// not X: X did not hold within the window, so it fails as soon as X holds.
function negate(result) {
  if (result === HOLDS) return FAILS;
  return result === FAILS ? HOLDS : PENDING;
}

// all stops at the first part that fails, any at the first that holds; a
// pending part never decides a group.
async function combine(parts, decisive) {
  let isPending = false;
  for (const part of parts) {
    const result = await part();
    if (result === decisive) return decisive;
    isPending ||= result === PENDING;
  }
  if (isPending) return PENDING;
  return decisive === HOLDS ? FAILS : HOLDS;
}

function compared(actual, comparison, expected) {
  return isUnreadable(actual) ? actual : actual !== null && COMPARE[comparison](actual, expected);
}

// A page read waits no longer than what is left of the window, but every read
// gets a short floor so the page can answer, one that starts near the end too.
const readTimeout = (check) =>
  Math.max(MIN_READ_TIMEOUT_MS, Math.min(CONDITION_READ_TIMEOUT_MS, check.deadline - performance.now()));

function createProbe(page, check) {
  const resolve = (value) => resolveCheck(value, check);
  return {
    url: () => page.url(),
    count: (locator) => locator.count(),
    read: (locator, source) => readSource(locator, source, readTimeout(check)),
    number: (locator, source) => readNumber(locator, source, readTimeout(check)),
    date: (locator, source, formats) => readDate(locator, source, { formats, timeout: readTimeout(check) }),
    state: async (locator, state) => resolve(await readState(locator, state, readTimeout(check))),
    text: (actual, match) => resolve(matchesText(actual, match)),
    compare: (actual, comparison, expected) => resolve(compared(actual, comparison, expected)),
    inRange: (day, range) => resolve(isUnreadable(day) ? day : isInRange(day, range, check.today)),
    not: negate,
    all: (parts) => combine(parts, FAILS),
    any: (parts) => combine(parts, HOLDS),
  };
}

// A page error that comes and goes keeps the condition pending until the end.
async function evaluateOnce(evaluate, page, check) {
  try {
    return await evaluate(createProbe(page, check));
  } catch (error) {
    if (check.isFinal || error instanceof ConditionError) throw error;
    return PENDING;
  }
}

// Decided as soon as the predicate resolves: true when it holds, false when a
// negated check sees what it negates; otherwise at the last evaluation, which
// runs at or after the end of the window, so 0 is one check.
async function observeCondition(spec, evaluate, options) {
  const { page, windowMs } = spec;
  if (page.isClosed()) throw new ConditionError('The tab of the condition is closed');
  await page.waitForLoadState('domcontentloaded', { timeout: DEFAULT_WAIT_MS });
  const today = todayOf(options.env, new Date());
  const deadline = performance.now() + windowMs;
  for (;;) {
    if (page.isClosed()) throw new ConditionError('The tab of the condition is closed');
    const isFinal = performance.now() >= deadline;
    const result = await evaluateOnce(evaluate, page, { isFinal, today, deadline });
    // At the last look every check resolves, so nothing is pending then.
    if (result !== PENDING || isFinal) return result === HOLDS;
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
