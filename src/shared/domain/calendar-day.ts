import {
  MAX_RELATIVE_DAYS,
  isCalendarDay,
  type DayValue,
} from './condition.ts';

const TODAY_WORD = 'today';
/** A signed whole number of days from today: `+3`, `-14`. */
const DISTANCE = /^[+-]\d{1,4}$/u;
const DAY_MS = 86_400_000;
const PAD = 2;
const YEAR_PAD = 4;

function pad(value: number, width: number = PAD): string {
  return String(value).padStart(width, '0');
}

/** A calendar day plus `days`, both read and written as `yyyy-MM-dd`. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const moved = new Date(Date.UTC(year, month - 1, date) + days * DAY_MS);
  return `${pad(moved.getUTCFullYear(), YEAR_PAD)}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`;
}

/**
 * A day typed by a person: `yyyy-MM-dd`, `today`, `+N` or `-N` days from
 * `today`. `null` for anything else, a day that does not exist included.
 */
export function readDayText(text: string, today: string): string | null {
  if (isCalendarDay(text)) return text;
  if (text === TODAY_WORD) return today;
  if (!DISTANCE.test(text)) return null;
  const days = Number(text);
  return Math.abs(days) <= MAX_RELATIVE_DAYS ? addDays(today, days) : null;
}

export function resolveDay(value: DayValue, today: string): string {
  return value.kind === 'absolute' ? value.date : addDays(today, value.days);
}

/**
 * The day a run reads its relative dates on: the one `BROWSER_RECORDER_TODAY`
 * pins when it is a real day, else the machine's local day at `now`.
 */
export function runDay(pinned: string | undefined, now: Date): string {
  return isCalendarDay(pinned) ? pinned : localDay(now);
}

/** The calendar day of a moment in the machine's local time zone. */
export function localDay(now: Date): string {
  return `${pad(now.getFullYear(), YEAR_PAD)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
