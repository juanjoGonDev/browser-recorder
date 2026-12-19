import {
  MAX_RELATIVE_DAYS,
  isCalendarDay,
  type DayValue,
} from '../../shared/domain/condition.ts';

/** A day as a person types it: `yyyy-MM-dd`, `today`, `+N` or `-N`. */
export function dayText(day: DayValue): string {
  if (day.kind === 'absolute') return day.date;
  if (day.days === 0) return TODAY;
  return day.days > 0 ? `+${String(day.days)}` : String(day.days);
}

const RELATIVE_DAY = /^[-+]\d{1,4}$/u;
const TODAY = 'today';

/** The day a person typed, or `null` when it is none of the four forms. */
export function readDay(text: string): DayValue | null {
  const day = text.trim();
  if (day === TODAY) return { kind: 'relative', days: 0 };
  const days = Number(day);
  if (RELATIVE_DAY.test(day) && Math.abs(days) <= MAX_RELATIVE_DAYS) {
    return { kind: 'relative', days };
  }
  return isCalendarDay(day) ? { kind: 'absolute', date: day } : null;
}
