// Results at replay time: an assert or an extract is evaluated here, in the
// script, and reported as one bounded ::result marker. It builds on the
// condition prelude (its observation and its day reader). Plain JavaScript
// inside a raw string, like every prelude: no backticks and no dollar-brace.
export const resultPrelude = String.raw`const RESULT_MAX_STRING = 2000;
const RESULT_MAX_JSON_BYTES = 16384;
const RESULT_MAX_RAW = 20000;
const RESULT_READ_TIMEOUT_MS = 1000;
const RESULT_MAX_MESSAGE = 200;
const RESULT_MAX_DIGITS = 15;
const RESULT_DEFAULT_SYMBOLS = { '€': 'EUR', '£': 'GBP', '¥': 'JPY' };
const RESULT_TRUE_WORDS = ['true', 'yes', 'on', '1'];
const RESULT_FALSE_WORDS = ['false', 'no', 'off', '0'];

class ResultError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

class StopRun extends Error {}

const GROUP_SPACES = /[ \u00a0\u202f\u2009]/u;

function markPattern(mark) {
  if (mark === ' ') return '[ \\u00a0\\u202f\\u2009]';
  return mark === '.' ? '\\.' : mark;
}

function numberShape(locale) {
  const grouped = locale.group === '' ? '' : '|\\d{1,3}(?:' + markPattern(locale.group) + '\\d{3})+';
  return new RegExp('^[-+]?(?:\\d+' + grouped + ')(?:' + markPattern(locale.decimal) + '\\d+)?$', 'u');
}

function readNumberText(text, locale) {
  const found = /[-+]?\d[\d.,' \u00a0\u202f\u2009]*/u.exec(text.replace(/\u2212/gu, '-'));
  if (found === null) throw new ResultError('parse-failed', 'The text holds no number');
  const trimmed = found[0].replace(/[.,' \u00a0\u202f\u2009]+$/u, '');
  if (!numberShape(locale).test(trimmed) || trimmed.replace(/\D/gu, '').length > RESULT_MAX_DIGITS) {
    throw new ResultError('parse-failed', 'The text is not a number written with this locale');
  }
  const ungrouped = locale.group === '' ? trimmed : trimmed.split(locale.group === ' ' ? GROUP_SPACES : locale.group).join('');
  return Number(ungrouped.replace(locale.decimal, '.'));
}

function currencyOf(text, transform) {
  if (transform.currency !== undefined) return transform.currency;
  const symbols = { ...RESULT_DEFAULT_SYMBOLS, ...(transform.symbols ?? {}) };
  const symbol = Object.keys(symbols)
    .sort((a, b) => b.length - a.length)
    .find((candidate) => text.includes(candidate));
  if (symbol === undefined) throw new ResultError('ambiguous-currency', 'The currency of the amount is not declared');
  return symbols[symbol];
}

function readBooleanResult(text) {
  const word = text.trim().toLowerCase();
  if (RESULT_TRUE_WORDS.includes(word)) return true;
  if (RESULT_FALSE_WORDS.includes(word)) return false;
  throw new ResultError('parse-failed', 'The text is not a yes or no');
}

function readDateResult(text, transform) {
  const day = parseDay(text, transform.formats);
  if (day === null) throw new ResultError('parse-failed', 'The text holds no date in the listed formats');
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

let matchRunner = null;

function readMatchResult(text, transform) {
  const source = '(() => { const found = new RegExp(pattern, "u").exec(text); return found === null ? null : (found[group] ?? null); })()';
  matchRunner ??= { context: vm.createContext({}), script: new vm.Script(source) };
  Object.assign(matchRunner.context, { text, pattern: transform.pattern, group: transform.group });
  let matched;
  try {
    matched = matchRunner.script.runInContext(matchRunner.context, { timeout: PATTERN_TIMEOUT_MS });
  } catch (error) {
    if (error?.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw error;
    throw new ResultError('limit-exceeded', 'The pattern took too long');
  }
  if (matched === null) throw new ResultError('parse-failed', 'The pattern found nothing in the text');
  return matched;
}

const RESULT_TRANSFORMS = {
  'trim': (text) => text.trim(),
  'collapse-whitespace': (text) => text.replace(/\s+/gu, ' ').trim(),
  'lowercase': (text) => text.toLowerCase(),
  'match': readMatchResult,
  'number': readNumberText,
  'money': (text, transform) => ({ amount: readNumberText(text, transform), currency: currencyOf(text, transform) }),
  'boolean': readBooleanResult,
  'date': readDateResult,
};

function applyTransforms(text, transforms) {
  const raw = text.slice(0, RESULT_MAX_RAW);
  const value = transforms.reduce((current, transform) => RESULT_TRANSFORMS[transform.kind](current, transform), raw);
  if (typeof value === 'string' && value.length > RESULT_MAX_STRING) {
    throw new ResultError('limit-exceeded', 'The text is longer than ' + RESULT_MAX_STRING + ' characters');
  }
  return value;
}

function resultCodeOf(error) {
  if (error instanceof ResultError) return error.code;
  if (error instanceof UnreadableError) return 'parse-failed';
  const message = String(error?.message ?? '');
  if (/closed/iu.test(message)) return 'page-closed';
  if (error instanceof ConditionError) return /matches \d+ elements/u.test(message) ? 'ambiguous-locator' : null;
  return null;
}

async function readExtractText(locator, source, timeout) {
  if (source.kind === 'value') return locator.inputValue({ timeout });
  if (source.kind === 'text') return locator.innerText({ timeout });
  return locator.getAttribute(source.name, { timeout });
}

async function guardSensitive(locator, spec) {
  const isPassword = await locator.evaluate((element) => element instanceof HTMLInputElement && element.type === 'password');
  if (isPassword || (spec.isSensitiveField && spec.source.kind === 'value')) {
    throw new ResultError('sensitive-source', 'The element holds a value that is never extracted');
  }
}

async function collectItems(spec, locator, count) {
  if (spec.multiple === null && count > 1) {
    throw new ResultError('ambiguous-locator', 'The target matches ' + count + ' elements, not one');
  }
  const total = spec.multiple === null ? 1 : Math.min(count, spec.multiple.maxItems);
  const values = [];
  for (let index = 0; index < total; index += 1) {
    const item = spec.multiple === null ? locator : locator.nth(index);
    await guardSensitive(item, spec);
    const text = await readExtractText(item, spec.source, RESULT_READ_TIMEOUT_MS);
    if (text === null) return null;
    values.push(applyTransforms(text, spec.transforms));
  }
  return spec.multiple === null ? values[0] : values;
}

function outcomeOfAbsence(spec) {
  if (spec.source.kind === 'count') return { status: 'ok', value: 0 };
  if (spec.source.kind === 'exists') return { status: 'ok', value: false };
  return { status: spec.isRequired ? 'not-found' : 'missing', value: null };
}

function withResults(rt, declared) {
  const settled = new Map();
  const byName = new Map(declared.map((each) => [each.name, each]));

  function totalBytes() {
    const output = Object.fromEntries([...settled.values()].map((entry) => [entry.name, entry.value]));
    return Buffer.byteLength(JSON.stringify(output));
  }

  function record(name, outcome) {
    const entry = { name, kind: byName.get(name).kind, step: byName.get(name).step, type: byName.get(name).type, ...outcome };
    settled.set(name, entry);
    if (totalBytes() > RESULT_MAX_JSON_BYTES) {
      settled.set(name, { ...entry, status: 'error', value: null, code: 'limit-exceeded', message: 'The results are larger than ' + RESULT_MAX_JSON_BYTES + ' bytes' });
      throw new ResultError('limit-exceeded', 'The results are larger than ' + RESULT_MAX_JSON_BYTES + ' bytes');
    }
  }

  function fail(name, error) {
    const code = resultCodeOf(error);
    if (code === null) throw error;
    const message = String(error.message).split('\n')[0].slice(0, RESULT_MAX_MESSAGE);
    settled.set(name, { name, kind: byName.get(name).kind, step: byName.get(name).step, type: byName.get(name).type, status: 'error', value: null, code, message });
    throw error;
  }

  async function wait(spec, evaluate) {
    return rt.decide({ page: spec.page, windowMs: spec.windowMs, then: null, else: null }, evaluate);
  }

  async function readExtract(spec, locator) {
    const isThere = await wait(spec, async (probe) => probe.compare(await probe.count(locator), '>', 0));
    if (!isThere) return outcomeOfAbsence(spec);
    if (spec.source.kind === 'count') return { status: 'ok', value: Number(await locator.count()) };
    if (spec.source.kind === 'exists') return { status: 'ok', value: true };
    const value = await collectItems(spec, locator, await locator.count());
    return value === null ? outcomeOfAbsence(spec) : { status: 'ok', value };
  }

  return Object.assign(rt, {
    async extract(spec, locator) {
      let outcome;
      try {
        outcome = await readExtract(spec, locator);
        record(spec.name, outcome);
      } catch (error) {
        return fail(spec.name, error);
      }
      if (outcome.status === 'not-found') throw new ResultError('not-found', 'The element of ' + spec.name + ' was not found');
    },
    async assert(spec, evaluate) {
      let holds;
      try {
        holds = await wait(spec, evaluate);
        record(spec.name, { status: holds ? 'passed' : 'false', value: holds });
      } catch (error) {
        return fail(spec.name, error);
      }
      if (!holds && spec.onFalse === 'stop') throw new StopRun('stopped');
    },
    resultNumber(name) {
      const value = settled.get(name)?.value;
      const number = value !== null && typeof value === 'object' ? value.amount : value;
      if (typeof number !== 'number') throw new ResultError('missing-subject', 'The result ' + name + ' has no number');
      return number;
    },
    finishResults(isComplete) {
      for (const each of declared) {
        const entry = settled.get(each.name) ?? (isComplete ? { ...each, status: 'skipped', value: null } : null);
        if (entry !== null) process.stdout.write('::result ' + JSON.stringify(entry) + '\n');
      }
    },
    async finish(error) {
      if (!(error instanceof StopRun)) {
        rt.finishResults(false);
        return rt.fail(error);
      }
      await rt.settle();
      rt.finishResults(true);
      rt.done();
    },
  });
}
`;
