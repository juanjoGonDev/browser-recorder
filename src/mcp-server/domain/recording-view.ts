import type { Recording } from '../../shared/domain/recording.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
import { reduceUrl } from '../../shared/domain/reduce-url.ts';
import { inputViewsOf } from './input-schema.ts';

/** What a client may be sent as one step tree: well under the 1 MiB line. */
export const MAX_VIEW_STEPS = 2000;
export const MAX_VIEW_BYTES = 900 * 1024;

/**
 * A recording as a client with the Edit permission reads it: the file's own
 * `events` tree, every step numbered in run order, with what must stay hidden
 * replaced by `{ "masked": "<step>/<field path>" }`.
 */
export interface RecordingView {
  readonly slug: string;
  readonly name: string;
  readonly revision: string;
  readonly schemaVersion: 2 | 3 | 4;
  readonly startUrl: string | null;
  readonly inputs: readonly InputDeclaration[];
  readonly durationMs: number;
  readonly events: readonly unknown[];
}

export type RecordingViewResult =
  | { readonly kind: 'view'; readonly view: RecordingView }
  | { readonly kind: 'too-large' };

/** What a placeholder stands for: the kind of field that held it. */
export type MaskedKind = 'fill-value' | 'url' | 'text';

export interface MaskedValue {
  readonly key: string;
  readonly kind: MaskedKind;
  /** Run-order number of the step that held it. */
  readonly step: number;
  /** The hidden value itself: it never leaves the process. */
  readonly value: unknown;
}

interface Masking {
  /** Literal text typed into sensitive fields, which may echo elsewhere. */
  readonly sensitive: readonly string[];
  /** Receives every value a placeholder hides, when a caller needs them. */
  readonly found?: MaskedValue[];
}

type Place = { readonly index: number; readonly path: readonly string[] };

/** The placeholder for `value`, which `masking` remembers when asked to. */
function hide(
  masking: Masking,
  at: Place,
  hidden: { readonly kind: MaskedKind; readonly value: unknown },
): { masked: string } {
  const placeholder = masked(at.index, at.path);
  masking.found?.push({
    key: placeholder.masked,
    step: at.index,
    ...hidden,
  });
  return placeholder;
}

const URL_KINDS: ReadonlySet<string> = new Set([
  'goto',
  'wait-for-url',
  'page-opened',
]);
const CHILD_KEYS: ReadonlySet<string> = new Set(['then', 'else', 'body']);
/** Words of the model, not text of a page: a password never masks them. */
const STRUCTURAL_KEYS: ReadonlySet<string> = new Set([
  'kind',
  'pageId',
  'openerPageId',
  'button',
  'cause',
  'dialogType',
  'action',
  'ifNone',
  'ifExhausted',
  'state',
  'operator',
  'comparison',
  'format',
  'formats',
  'language',
  'modifiers',
]);
const QUERY_OR_FRAGMENT = /[?#]/u;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function masked(index: number, path: readonly string[]): { masked: string } {
  return { masked: [String(index), ...path].join('/') };
}

/** Literal text typed into sensitive fields, which may echo elsewhere. */
export function sensitiveValuesOf(recording: Recording): readonly string[] {
  const typed = flattenSteps(recording.events).flatMap((event) =>
    event.kind === 'fill' &&
    event.isSensitive &&
    typeof event.value === 'string'
      ? [event.value]
      : [],
  );
  return [...new Set(typed.filter((value) => value !== ''))];
}

function maskNode(node: unknown, at: Place, masking: Masking): unknown {
  if (typeof node === 'string') {
    const isEcho = masking.sensitive.some((value) => node.includes(value));
    return isEcho ? hide(masking, at, { kind: 'text', value: node }) : node;
  }
  if (Array.isArray(node)) {
    return node.map((item: unknown, position) =>
      maskNode(item, { ...at, path: [...at.path, String(position)] }, masking),
    );
  }
  if (!isRecord(node)) return node;
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [
      key,
      typeof value === 'string' && STRUCTURAL_KEYS.has(key)
        ? value
        : maskNode(value, { ...at, path: [...at.path, key] }, masking),
    ]),
  );
}

/** A sensitive fill hides its text and its template; an input source is a name. */
function isHiddenValue(event: RecordingEvent, key: string): boolean {
  if (event.kind !== 'fill' || !event.isSensitive || key !== 'value') {
    return false;
  }
  return typeof event.value === 'string' || event.value.kind === 'template';
}

function maskField(
  event: RecordingEvent,
  field: { readonly key: string; readonly value: unknown },
  at: { readonly index: number; readonly masking: Masking },
): unknown {
  const { key, value } = field;
  const place = { index: at.index, path: [key] };
  if (isHiddenValue(event, key)) {
    return hide(at.masking, place, { kind: 'fill-value', value });
  }
  if (key === 'url' && URL_KINDS.has(event.kind)) {
    if (typeof value !== 'string' || !QUERY_OR_FRAGMENT.test(value)) {
      return value;
    }
    const hidden = hide(at.masking, place, { kind: 'url', value });
    return { ...hidden, preview: reduceUrl(value) };
  }
  if (typeof value === 'string' && STRUCTURAL_KEYS.has(key)) return value;
  return maskNode(value, { index: at.index, path: [key] }, at.masking);
}

function childrenOf(
  event: RecordingEvent,
): Readonly<Record<string, readonly RecordingEvent[]>> {
  if (event.kind === 'if') return { then: event.then, else: event.else };
  return event.kind === 'repeat' ? { body: event.body } : {};
}

function viewEvents(
  events: readonly RecordingEvent[],
  masking: Masking,
  counter: { next: number },
): readonly unknown[] {
  return events.map((event) => {
    const index = counter.next;
    counter.next += 1;
    const own = Object.entries(event)
      .filter(([key]) => !CHILD_KEYS.has(key))
      .map(([key, value]): [string, unknown] => [
        key,
        maskField(event, { key, value }, { index, masking }),
      ]);
    const children = Object.entries(childrenOf(event)).map(
      ([key, list]): [string, unknown] => [
        key,
        viewEvents(list, masking, counter),
      ],
    );
    return { index, ...Object.fromEntries([...own, ...children]) };
  });
}

/** Every value `viewRecording` hides, with the placeholder key that stands for it. */
export function collectMasked(recording: Recording): readonly MaskedValue[] {
  const found: MaskedValue[] = [];
  const masking = { sensitive: sensitiveValuesOf(recording), found };
  viewEvents(recording.events, masking, { next: 0 });
  return found;
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** The view of a recording, or `too-large` when it will not fit a message. */
export function viewRecording(
  recording: Recording,
  revision: string,
): RecordingViewResult {
  if (flattenSteps(recording.events).length > MAX_VIEW_STEPS) {
    return { kind: 'too-large' };
  }
  const masking = { sensitive: sensitiveValuesOf(recording) };
  const view: RecordingView = {
    slug: recording.slug,
    name: recording.name,
    revision,
    schemaVersion: recording.schemaVersion,
    startUrl:
      recording.startUrl === null ? null : reduceUrl(recording.startUrl),
    inputs: inputViewsOf(recording.inputs ?? []),
    durationMs: recording.durationMs,
    events: viewEvents(recording.events, masking, { next: 0 }),
  };
  const isTooLarge = byteLength(JSON.stringify(view)) > MAX_VIEW_BYTES;
  return isTooLarge ? { kind: 'too-large' } : { kind: 'view', view };
}
