import type {
  ResultRecord,
  ScalarValue,
} from '../../shared/domain/result-record.ts';
import { sanitize } from '../../shared/domain/terminal-text.ts';

function scalarText(value: ScalarValue): string {
  return typeof value === 'object'
    ? `${String(value.amount)} ${value.currency}`
    : String(value);
}

function valueText(result: ResultRecord): string {
  const { status, value, code } = result;
  if (status === 'error') return `(error: ${String(code)})`;
  if (value === null) return `(${status})`;
  return Array.isArray(value)
    ? value.map(scalarText).join(', ')
    : scalarText(value as ScalarValue);
}

/** The `results` block: one `name  value` line per result, in step order. */
export function formatResults(results: readonly ResultRecord[]): string[] {
  if (results.length === 0) return [];
  return [
    'results',
    ...results.map((each) => `  ${each.name}  ${sanitize(valueText(each))}`),
  ];
}
