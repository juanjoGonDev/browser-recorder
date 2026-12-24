import {
  BUNDLED_EPHEMERAL,
  type BrowserChoice,
  type BrowserId,
  type ProfileMode,
} from '../../shared/domain/browser-choice.ts';
import type { Display, Recording } from '../../shared/domain/recording.ts';
import { MAX_BRANCH_DEPTH } from '../../shared/domain/condition.ts';
import {
  containsCondition,
  resultSteps,
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
import {
  describePageProblem,
  pageOrderProblems,
} from '../../shared/domain/page-order.ts';
import { parseCertificateAssignment } from './parse-certificate-assignment.ts';
import { parseCertificateRequests } from './parse-certificate-requests.ts';
import { parseCondition } from './parse-condition.ts';
import { numberDialogs, readDialog } from './parse-dialogs.ts';
import {
  checkResultNames,
  checkResultReferences,
  readAssert,
  readExtract,
} from './parse-result-steps.ts';
import { readPickFirst, readRepeat } from './parse-workflow-steps.ts';
import { parseInputs } from './parse-inputs.ts';
import {
  checkReferences,
  readFillValue,
  readUrlValue,
} from './parse-value-sources.ts';

const LEGACY_SCHEMA_VERSION = 1;
const LINEAR_SCHEMA_VERSION = 2;
/**
 * Written only when a step holds a condition or the recording uses inputs, so
 * older releases refuse it.
 */
const CONDITIONS_SCHEMA_VERSION = 3;
/** Written only when a step is an `assert` or an `extract`. */
const RESULTS_SCHEMA_VERSION = 4;
const SUPPORTED_VERSIONS: ReadonlySet<unknown> = new Set([
  LEGACY_SCHEMA_VERSION,
  LINEAR_SCHEMA_VERSION,
  CONDITIONS_SCHEMA_VERSION,
  RESULTS_SCHEMA_VERSION,
]);
const STATUSES: ReadonlySet<unknown> = new Set(['recording', 'complete']);
const DISPLAY_KINDS: ReadonlySet<unknown> = new Set(['window', 'emulated']);
const PROFILE_MODES: ReadonlySet<unknown> = new Set([
  'managed',
  'copy-of-real',
  'ephemeral',
]);

type Fields = Readonly<Record<string, unknown>>;

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(fields: Fields, field: string): string {
  const value = fields[field];
  return typeof value === 'string' ? value : fail(field, 'a string');
}

function readNumber(fields: Fields, field: string): number {
  const value = fields[field];
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : fail(field, 'a number');
}

function readStartUrl(fields: Fields): string | null {
  const value = fields['startUrl'];
  if (value === null || typeof value === 'string') return value;
  return fail('startUrl', 'a string or null');
}

function readSize(
  value: unknown,
  field: string,
): { width: number; height: number } {
  const size = isObject(value) ? value : {};
  const { width, height } = size as { width?: unknown; height?: unknown };
  if (typeof width !== 'number' || typeof height !== 'number') {
    return fail(field, 'an object with width and height');
  }
  return { width, height };
}

function readDisplay(fields: Fields): Display {
  const value = fields['display'];
  if (!isObject(value) || !DISPLAY_KINDS.has(value['kind'])) {
    return fail('display', "an object with kind 'window' or 'emulated'");
  }
  return {
    kind: value['kind'] as Display['kind'],
    ...readSize(value, 'display'),
  };
}

/**
 * The id stays a plain string on purpose: a file edited to name a browser this
 * version does not know must still load, and replay falls back to the bundled
 * one instead of refusing the recording.
 */
function readBrowser(fields: Fields): BrowserChoice {
  const value = fields['browser'];
  const isChoice =
    isObject(value) &&
    typeof value['browserId'] === 'string' &&
    PROFILE_MODES.has(value['profileMode']) &&
    (value['sourceProfile'] === null ||
      typeof value['sourceProfile'] === 'string');
  if (!isChoice) {
    return fail(
      'browser',
      'an object with a browserId, a profileMode (managed, copy-of-real or ephemeral) and a sourceProfile',
    );
  }
  return {
    browserId: value['browserId'] as BrowserId,
    profileMode: value['profileMode'] as ProfileMode,
    sourceProfile: value['sourceProfile'] as string | null,
  };
}

/** Version 1 pinned emulated metrics and never named a browser. */
function readLegacyBrowserFields(
  fields: Fields,
): Pick<Recording, 'display' | 'browser'> {
  return {
    display: {
      kind: 'emulated',
      ...readSize(fields['viewport'], 'viewport'),
    },
    browser: BUNDLED_EPHEMERAL,
  };
}

function readBrowserFields(
  fields: Fields,
  version: unknown,
): Pick<Recording, 'display' | 'browser'> {
  return version === LEGACY_SCHEMA_VERSION
    ? readLegacyBrowserFields(fields)
    : { display: readDisplay(fields), browser: readBrowser(fields) };
}

function readCertificateAssignment(
  fields: Fields,
): Pick<Recording, 'certificate'> {
  const value = fields['certificate'];
  return value === undefined
    ? {}
    : { certificate: parseCertificateAssignment(value) };
}

/** Absent when empty, so a recording without requests keeps its exact bytes. */
function readCertificateRequests(
  fields: Fields,
): Pick<Recording, 'certificateRequests'> {
  const requests = parseCertificateRequests(fields['certificateRequests']);
  return requests.length === 0 ? {} : { certificateRequests: requests };
}

function readIf(fields: Fields, field: string, depth: number): RecordingEvent {
  if (depth >= MAX_BRANCH_DEPTH) {
    return fail(field, `an if nested at most ${String(MAX_BRANCH_DEPTH)} deep`);
  }
  return {
    ...(fields as unknown as Extract<RecordingEvent, { kind: 'if' }>),
    condition: parseCondition(fields['condition'], `${field}.condition`),
    then: readSteps(fields['then'], `${field}.then`, depth + 1),
    else: readSteps(fields['else'], `${field}.else`, depth + 1),
  };
}

/** A fill's value and a goto's URL are read to their last field. */
function readValues(fields: Fields, field: string): RecordingEvent {
  const event = fields as unknown as RecordingEvent;
  if (event.kind === 'fill') {
    return {
      ...event,
      value: readFillValue(fields['value'], `${field}.value`),
    };
  }
  if (event.kind === 'goto') {
    return { ...event, url: readUrlValue(fields['url'], `${field}.url`) };
  }
  return event;
}

const PAGE_ID = /^page\d+$/u;

type StepReader = (
  fields: Fields,
  field: string,
  depth: number,
) => RecordingEvent;

const STEP_READERS: Readonly<Record<string, StepReader>> = {
  if: readIf,
  repeat: (fields, field, depth) =>
    readRepeat(fields, field, { depth, readBody: readSteps }),
  'pick-first': readPickFirst,
  dialog: readDialog,
  assert: readAssert,
  extract: readExtract,
};

// Other kinds keep the loose check they always had: generating the script
// refuses a kind it does not know.
function readStep(
  value: unknown,
  field: string,
  depth: number,
): RecordingEvent {
  const isEvent =
    isObject(value) &&
    typeof value['kind'] === 'string' &&
    typeof value['offsetMs'] === 'number' &&
    typeof value['pageId'] === 'string';
  if (!isEvent) return fail(field, 'an event with kind, offsetMs and pageId');
  // The page id becomes a variable name in the generated script: only the
  // shape the recorder writes may pass.
  if (!PAGE_ID.test(value['pageId'] as string)) {
    return fail(`${field}.pageId`, "a page id like 'page1'");
  }
  const read = STEP_READERS[value['kind'] as string];
  return read === undefined
    ? readValues(value, field)
    : read(value, field, depth);
}

function readSteps(
  value: unknown,
  field: string,
  depth: number,
): readonly RecordingEvent[] {
  if (!Array.isArray(value)) return fail(field, 'an array');
  return (value as readonly unknown[]).map((step, index) =>
    readStep(step, `${field}[${String(index)}]`, depth),
  );
}

// A tab only one branch opens is never assigned when the other runs, so a
// later step on it would fail mid-replay: refuse it as the editor does.
function refuseBranchOnlyTabs(events: readonly RecordingEvent[]): void {
  const problem = pageOrderProblems(events).find(
    (found) => found.kind === 'one-branch',
  );
  if (problem !== undefined) throw new Error(describePageProblem(problem));
}

function readStatus(fields: Fields): Recording['status'] {
  const value = fields['status'];
  return STATUSES.has(value)
    ? (value as Recording['status'])
    : fail('status', "'recording' or 'complete'");
}

/** Whether a step types or visits something other than a recorded string. */
function hasValueSource(events: readonly RecordingEvent[]): boolean {
  return flattenSteps(events).some(
    (event) =>
      (event.kind === 'fill' && typeof event.value !== 'string') ||
      (event.kind === 'goto' && typeof event.url !== 'string') ||
      (event.kind === 'dialog' && event.action === null),
  );
}

function schemaVersionOf(
  events: readonly RecordingEvent[],
  inputs: readonly InputDeclaration[],
): Recording['schemaVersion'] {
  if (resultSteps(events).length > 0) return RESULTS_SCHEMA_VERSION;
  const isExtended =
    containsCondition(events) || inputs.length > 0 || hasValueSource(events);
  return isExtended ? CONDITIONS_SCHEMA_VERSION : LINEAR_SCHEMA_VERSION;
}

/**
 * Validates parsed JSON by hand; never touches the file it came from. A
 * version 1 file reads as version 2 without being rewritten, and the version
 * follows the content: 3 with a condition or inputs, 2 without.
 */
export function parseRecording(raw: unknown): Recording {
  if (!isObject(raw)) return fail('content', 'an object');
  const version = raw['schemaVersion'];
  if (!SUPPORTED_VERSIONS.has(version)) {
    throw new Error(
      `Unsupported schemaVersion ${JSON.stringify(version)}; this version reads ${String(LEGACY_SCHEMA_VERSION)} to ${String(RESULTS_SCHEMA_VERSION)}. Update browser-recorder to open it.`,
    );
  }
  const inputs = parseInputs(raw['inputs']);
  const events = numberDialogs(readSteps(raw['events'], 'events', 0));
  checkReferences(events, inputs);
  checkResultNames(events);
  checkResultReferences(events);
  refuseBranchOnlyTabs(events);
  return {
    schemaVersion: schemaVersionOf(events, inputs),
    name: readString(raw, 'name'),
    slug: readString(raw, 'slug'),
    startUrl: readStartUrl(raw),
    createdAt: readString(raw, 'createdAt'),
    updatedAt: readString(raw, 'updatedAt'),
    status: readStatus(raw),
    durationMs: readNumber(raw, 'durationMs'),
    ...readBrowserFields(raw, version),
    ...readCertificateAssignment(raw),
    ...readCertificateRequests(raw),
    ...(inputs.length === 0 ? {} : { inputs }),
    events,
  };
}
