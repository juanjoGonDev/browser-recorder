import type { Recording } from '../../shared/domain/recording.ts';
import {
  collectMasked,
  sensitiveValuesOf,
  type MaskedValue,
} from './recording-view.ts';

/** A hidden value and where its page was when it was recorded. */
export interface MaskedField extends MaskedValue {
  /** The origin of the page a fill typed into; `null` when none was known. */
  readonly origin: string | null;
}

type Fields = Readonly<Record<string, unknown>>;

const URL_KINDS: ReadonlySet<unknown> = new Set([
  'goto',
  'wait-for-url',
  'page-opened',
]);
const BRANCH_KEYS = ['then', 'else', 'body'];
const TEMPLATE_HOLE = /\{[^}]*\}/gu;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Steps in run order, as a client's untrusted payload or a stored tree. */
function flattenLoose(events: unknown): readonly Fields[] {
  if (!Array.isArray(events)) return [];
  return events.flatMap((step: unknown) => {
    if (!isFields(step)) return [];
    return [step, ...BRANCH_KEYS.flatMap((key) => flattenLoose(step[key]))];
  });
}

function originOfUrl(url: unknown): string | null {
  const text =
    typeof url === 'string'
      ? url
      : isFields(url) && typeof url['text'] === 'string'
        ? url['text'].replaceAll(TEMPLATE_HOLE, 'x')
        : '';
  if (!URL.canParse(text)) return null;
  const { origin, protocol } = new URL(text);
  return protocol === 'http:' || protocol === 'https:' ? origin : null;
}

/**
 * The origin of the page every step runs on, by run-order number: the latest
 * `goto`, `wait-for-url` or `page-opened` URL of its tab before it.
 */
export function stepOrigins(events: unknown): readonly (string | null)[] {
  const byPage = new Map<unknown, string | null>();
  return flattenLoose(events).map((step) => {
    if (URL_KINDS.has(step['kind'])) {
      byPage.set(step['pageId'], originOfUrl(step['url']));
    }
    return byPage.get(step['pageId']) ?? null;
  });
}

/** Every masked field of a recording: what `get_recording` hid, and where. */
export function maskedFields(recording: Recording): readonly MaskedField[] {
  const origins = stepOrigins(recording.events);
  return collectMasked(recording).map((hidden) => ({
    ...hidden,
    origin: origins[hidden.step] ?? null,
  }));
}

const HIDDEN = '[masked]';

/**
 * A function that hides every value typed into a sensitive field of
 * `recording` wherever it shows up in a text, such as a step described by
 * the label it was recorded under.
 */
export function hiderOf(recording: Recording): (text: string) => string {
  const values = [...sensitiveValuesOf(recording)].sort(
    (a, b) => b.length - a.length,
  );
  return (text) =>
    values.reduce((shown, value) => shown.replaceAll(value, HIDDEN), text);
}
