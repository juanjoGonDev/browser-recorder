// Calendar days at replay time: reading a day out of page text and comparing
// it with a reference. Plain JavaScript inside a raw string, like every
// prelude: no backticks and no dollar-brace.
export const datePrelude = String.raw`const DAY_MS = 86400000;
const MONTH_NAMES = [
  ['january', 'enero'], ['february', 'febrero'], ['march', 'marzo'], ['april', 'abril'],
  ['may', 'mayo'], ['june', 'junio'], ['july', 'julio'], ['august', 'agosto'],
  ['september', 'septiembre', 'setiembre'], ['october', 'octubre'], ['november', 'noviembre'], ['december', 'diciembre'],
];

function dayOf(year, month, day) {
  const date = new Date(0);
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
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
function isClock(time, seconds) {
  if (time === undefined) return true;
  const [hours, minutes] = time.split(':').map(Number);
  return hours <= 23 && minutes <= 59 && Number(seconds) <= 59;
}

function isoDay(match) {
  const [, date, time, seconds = '00', zone] = match;
  const [year, month, day] = date.split('-');
  const written = dayOf(year, month, day);
  if (written === null || !isClock(time, seconds)) return null;
  if (zone === undefined) return written;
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
`;
