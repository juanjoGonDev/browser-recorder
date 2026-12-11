import type { DayValue } from '../../shared/domain/condition.ts';

/** A day as a person types it: `yyyy-MM-dd`, `today`, `+N` or `-N`. */
export function dayText(day: DayValue): string {
  if (day.kind === 'absolute') return day.date;
  if (day.days === 0) return 'today';
  return day.days > 0 ? `+${String(day.days)}` : String(day.days);
}
