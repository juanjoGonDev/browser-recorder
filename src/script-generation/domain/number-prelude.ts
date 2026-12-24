export const numberPrelude = String.raw`const GROUP_SPACES = /[ \u00a0\u202f\u2009]/u;
const NUMBER_RUN = /(?:(?<!\p{L})[.,](?=\d))?\d(?:[\d.,' \u00a0\u202f\u2009]*\d)?/gu;
const SIGN_BEFORE = /([-+])(\s*)(?:(?:\p{L}{0,3}\p{Sc}|[A-Z]{3})\s*)?$/u;
const DASH_BEFORE = /[-\u2012\u2013\u2014]\s*(?:\p{Sc}\s*)?$/u;
const TRAILING_MINUS = /^\s*\p{Sc}?\s*[-\u2013]\s*\p{Sc}?\s*$/u;

function markPattern(mark) {
  if (mark === ' ') return '[ \\u00a0\\u202f\\u2009]';
  return mark === '.' ? '\\.' : mark;
}

function numberShape(locale) {
  const grouped = locale.group === '' ? '' : '|\\d{1,3}(?:' + markPattern(locale.group) + '\\d{3})+';
  return new RegExp('^(?:\\d+' + grouped + ')(?:' + markPattern(locale.decimal) + '\\d+)?$', 'u');
}

function refuseNumber(reason) {
  throw new ResultError('parse-failed', reason);
}

function signOf(before, after) {
  if (/\([^\d()]*$/u.test(before) && /^[^\d()]*\)/u.test(after)) refuseNumber('The number is in parentheses');
  if (TRAILING_MINUS.test(after)) refuseNumber('The number has a trailing minus');
  const found = SIGN_BEFORE.exec(before);
  if (found === null) {
    if (DASH_BEFORE.test(before)) refuseNumber('The dash before the number is ambiguous');
    return '';
  }
  const head = before.slice(0, found.index);
  const isAttached = found[2] === '' && !/[\p{L}\p{N}]$/u.test(head);
  if (!isAttached && /[\p{L}\p{N}]/u.test(head)) refuseNumber('The dash before the number is ambiguous');
  return found[1];
}

function readNumberText(text, locale) {
  const plain = text.replace(/\u2212/gu, '-').replace(/\u2019/gu, "'");
  const runs = [...plain.matchAll(NUMBER_RUN)];
  if (runs.length !== 1) refuseNumber(runs.length === 0 ? 'The text holds no number' : 'The text holds several numbers');
  const [run] = runs;
  const sign = signOf(plain.slice(0, run.index), plain.slice(run.index + run[0].length));
  const digits = run[0].startsWith(locale.decimal) ? '0' + run[0] : run[0];
  if (!numberShape(locale).test(digits) || run[0].replace(/\D/gu, '').length > RESULT_MAX_DIGITS) {
    refuseNumber('The text is not a number written with this locale');
  }
  const ungrouped = locale.group === '' ? digits : digits.split(locale.group === ' ' ? GROUP_SPACES : locale.group).join('');
  return Number(sign + ungrouped.replace(locale.decimal, '.'));
}
`;
