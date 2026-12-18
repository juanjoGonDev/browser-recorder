import type { Target } from './locator.ts';
import type { RecordingEvent, RecordingEventKind } from './recording-event.ts';
import { reduceUrl } from './reduce-url.ts';
import { sanitize } from './terminal-text.ts';

export interface StepDescription {
  readonly kind: string;
  readonly target: string;
}

type Of<K extends RecordingEventKind> = Extract<RecordingEvent, { kind: K }>;

/** Where a step's URL is shown from: its reduced form unless a caller says otherwise. */
export type PlaceOf = (url: string) => string;

type Describers = {
  readonly [K in RecordingEventKind]: (event: Of<K>, place: PlaceOf) => string;
};

const FIRST_PAGE = 'page1';

/**
 * Where a URL points and nothing it carries: origin and path for web URLs, the
 * scheme alone for data, file and blob. Text that is not a URL keeps what
 * precedes its query so a stray address stays readable.
 */
function placeOf(url: string): string {
  if (!URL.canParse(url)) return url.split(/[?#]/u)[0] ?? '';
  return reduceUrl(url);
}

function targetText(target: Target): string {
  return target.description;
}

function filesText(count: number): string {
  return `${String(count)} ${count === 1 ? 'file' : 'files'}`;
}

/** One character may be part of a typed secret: only named keys are shown. */
function isTypedCharacter(key: string): boolean {
  return Array.from(key).length === 1;
}

function describePress(event: Of<'press'>): string {
  const field = event.target === null ? '' : targetText(event.target);
  if (isTypedCharacter(event.key)) return field;
  return field === '' ? event.key : `${event.key} in ${field}`;
}

/**
 * What a step acts on, never what it types: fill, select and dialog values
 * can be secrets and the terminal may be a CI log.
 */
const describers: Describers = {
  goto: (event, place) => place(event.url),
  'wait-for-url': (event, place) => place(event.url),
  reload: () => '',
  'go-back': () => '',
  'go-forward': () => '',
  'page-closed': () => '',
  click: (event) => targetText(event.target),
  dblclick: (event) => targetText(event.target),
  hover: (event) => targetText(event.target),
  check: (event) => targetText(event.target),
  fill: (event) => targetText(event.target),
  'select-option': (event) => targetText(event.target),
  press: describePress,
  scroll: (event) => `x ${String(event.x)}, y ${String(event.y)}`,
  'drag-and-drop': (event) =>
    `${targetText(event.source)} → ${targetText(event.target)}`,
  'set-input-files': (event) => filesText(event.fileNames.length),
  dialog: (event) => `${event.dialogType} → ${event.action}`,
  'page-opened': (event, place) => place(event.url),
};

/** The page a step runs on, before its target; nothing for the first page. */
export function pageTagOf(event: RecordingEvent): string {
  return event.pageId === FIRST_PAGE ? '' : `[${event.pageId}] `;
}

/**
 * What a step acts on. A caller that reduces URLs itself, such as the run log
 * that must look for typed values in the original text first, passes `place`.
 */
export function describeStep(
  event: RecordingEvent,
  place: PlaceOf = placeOf,
): StepDescription {
  const describe = describers[event.kind] as (
    value: RecordingEvent,
    place: PlaceOf,
  ) => string;
  return {
    kind: event.kind,
    target: sanitize(pageTagOf(event) + describe(event, place)),
  };
}
