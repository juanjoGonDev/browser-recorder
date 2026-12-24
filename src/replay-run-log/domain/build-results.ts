import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import {
  MAX_RESULTS_JSON_BYTES,
  type ResultRecord,
  type ScalarValue,
} from '../../shared/domain/result-record.ts';
import type { RunLogInput } from './run-log.ts';

type Clean = (text: string) => string;

export interface BuiltResults {
  readonly results: readonly ResultRecord[];
  readonly warnings: readonly string[];
}

const EMBEDDED_URL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/giu;
const RELATIVE_URL = /^(?:\/|\.{1,2}\/)[^\s?#]*[?#]\S*$/u;
const DROPPED_WARNING = 'A result the recording does not declare was dropped.';

/** A URL keeps where it points and loses what it carries. */
function withoutUrlSecrets(text: string): string {
  const reduced = text.replace(EMBEDDED_URL, (url) => reduceUrl(url));
  return RELATIVE_URL.test(reduced)
    ? (reduced.split(/[?#]/u)[0] ?? '')
    : reduced;
}

function isDeclared(
  events: readonly RecordingEvent[],
  result: ResultRecord,
): boolean {
  const step = events[result.step];
  if (step?.kind === 'assert') {
    return result.kind === 'assert' && step.name === result.name;
  }
  if (step?.kind !== 'extract' || result.kind !== 'extract') return false;
  const isShaped =
    result.value === null ||
    Array.isArray(result.value) === (step.multiple !== null);
  return step.name === result.name && step.type === result.type && isShaped;
}

/** Only text is masked: a parsed number, day or flag carries no free text. */
function cleanValue(result: ResultRecord, clean: Clean): ResultRecord {
  const { type, value } = result;
  if (type !== 'string' || value === null) return result;
  const scrub = (item: ScalarValue): ScalarValue =>
    typeof item === 'string' ? clean(withoutUrlSecrets(item)) : item;
  const cleaned = Array.isArray(value)
    ? value.map(scrub)
    : scrub(value as ScalarValue);
  return { ...result, value: cleaned };
}

function cleanResult(
  result: ResultRecord,
  cleaners: { readonly value: Clean; readonly message: Clean },
): ResultRecord {
  const cleaned = cleanValue(result, cleaners.value);
  return cleaned.message === undefined
    ? cleaned
    : { ...cleaned, message: cleaners.message(cleaned.message) };
}

function isWithinLimit(results: readonly ResultRecord[]): boolean {
  const values = results.map((each) => [each.name, each.value]);
  const json = JSON.stringify(Object.fromEntries(values));
  return new TextEncoder().encode(json).length <= MAX_RESULTS_JSON_BYTES;
}

/**
 * The results of the declared steps, first report of each name, cleaned and
 * within the size limit. The script's lines are checked, never trusted.
 */
export function buildResults(
  input: RunLogInput,
  cleaners: { readonly value: Clean; readonly message: Clean },
): BuiltResults {
  const events = flattenSteps(input.recording.events);
  const kept: ResultRecord[] = [];
  const names = new Set<string>();
  let isDropped = false;
  for (const result of input.results ?? []) {
    const isNew = !names.has(result.name) && isDeclared(events, result);
    const candidate = isNew ? cleanResult(result, cleaners) : null;
    if (candidate === null || !isWithinLimit([...kept, candidate])) {
      isDropped = true;
      continue;
    }
    names.add(result.name);
    kept.push(candidate);
  }
  return {
    results: kept.sort((a, b) => a.step - b.step),
    warnings: isDropped ? [DROPPED_WARNING] : [],
  };
}
