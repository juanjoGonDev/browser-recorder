import type { Locator } from '../../shared/domain/locator.ts';
import { InvalidLocator, readLocator } from './locator-argument.ts';
import type { ToolName } from './tool-definition.ts';

/** What a client proposes: the whole step tree and inputs it edited. */
interface EditPayload {
  readonly recording: string;
  /** The revision `get_recording` returned: the version it was made from. */
  readonly revision: string;
  /** As sent: the strict check reads them. */
  readonly events: readonly unknown[];
  readonly inputs: readonly unknown[];
}

export type ReplayTimingChoice = 'recorded' | 'human';

export type ToolArguments =
  | { readonly tool: 'list_recordings' }
  | { readonly tool: 'describe_recording'; readonly recording: string }
  | { readonly tool: 'get_last_run'; readonly recording: string }
  | { readonly tool: 'get_recording'; readonly recording: string }
  | { readonly tool: 'get_editing_guide' }
  | { readonly tool: 'undo_last_change'; readonly recording: string }
  | ({ readonly tool: 'validate_recording' } & EditPayload)
  | ({ readonly tool: 'update_recording'; readonly note: string } & EditPayload)
  | {
      readonly tool: 'inspect_page';
      readonly recording: string;
      /** The step the page is read before, counted from 0 in run order. */
      readonly stopBefore: number;
      readonly timing: ReplayTimingChoice;
      readonly inputs: Readonly<Record<string, unknown>>;
      readonly scope: Locator | null;
    }
  | {
      readonly tool: 'replay_recording';
      readonly recording: string;
      readonly isHeadless: boolean;
      readonly timing: ReplayTimingChoice;
      /** As sent: the resolver checks names, types and bounds. */
      readonly inputs: Readonly<Record<string, unknown>>;
    };

export type ParsedArguments =
  | { readonly kind: 'valid'; readonly args: ToolArguments }
  | { readonly kind: 'invalid'; readonly message: string };

type Fields = Readonly<Record<string, unknown>>;

const MAX_RECORDING_LENGTH = 200;
const RECORDING_FIELDS: readonly string[] = ['recording'];
const REPLAY_FIELDS: readonly string[] = [
  'recording',
  'headless',
  'timing',
  'inputs',
];
const INSPECT_FIELDS: readonly string[] = [
  'recording',
  'stopBefore',
  'timing',
  'inputs',
  'scope',
];
const MAX_STEP_NUMBER = 100_000;
const MAX_REVISION_LENGTH = 64;
const MAX_NOTE_LENGTH = 200;
const MAX_EDIT_STEPS = 2000;
const MAX_EDIT_BYTES = 900 * 1024;
const VALIDATE_FIELDS: readonly string[] = [
  'recording',
  'revision',
  'events',
  'inputs',
];
const UPDATE_FIELDS: readonly string[] = [...VALIDATE_FIELDS, 'note'];
const TIMINGS: readonly ReplayTimingChoice[] = ['recorded', 'human'];

class InvalidArguments extends Error {}

function readRecording(fields: Fields): string {
  const value = fields['recording'];
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '' || text.length > MAX_RECORDING_LENGTH) {
    throw new InvalidArguments(
      `"recording" must be the name or the slug of a recording (at most ${String(MAX_RECORDING_LENGTH)} characters).`,
    );
  }
  return text;
}

function readHeadless(fields: Fields): boolean {
  const value = fields['headless'] ?? false;
  if (typeof value !== 'boolean') {
    throw new InvalidArguments('"headless" must be true or false.');
  }
  return value;
}

function readTiming(fields: Fields): ReplayTimingChoice {
  const timing = TIMINGS.find(
    (known) => known === (fields['timing'] ?? 'recorded'),
  );
  if (timing === undefined) {
    throw new InvalidArguments('"timing" must be "recorded" or "human".');
  }
  return timing;
}

function readInputs(fields: Fields): Fields {
  const value = fields['inputs'];
  if (value === undefined) return {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidArguments(
      '"inputs" must be an object of input names and values.',
    );
  }
  return value as Fields;
}

function readStopBefore(fields: Fields): number {
  const value = fields['stopBefore'];
  if (
    !Number.isInteger(value) ||
    (value as number) < 0 ||
    (value as number) > MAX_STEP_NUMBER
  ) {
    throw new InvalidArguments(
      '"stopBefore" must be the number of a step, counted from 0, as describe_recording shows it.',
    );
  }
  return value as number;
}

function readScope(fields: Fields): Locator | null {
  const value = fields['scope'];
  return value === undefined ? null : readLocator(value);
}

function readRevision(fields: Fields): string {
  const value = fields['revision'];
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '' || text.length > MAX_REVISION_LENGTH) {
    throw new InvalidArguments(
      '"revision" must be the revision get_recording returned.',
    );
  }
  return text;
}

function readList(fields: Fields, name: string): readonly unknown[] {
  const value = fields[name];
  if (!Array.isArray(value)) {
    throw new InvalidArguments(
      `"${name}" must be the complete list, as get_recording returned it.`,
    );
  }
  return value;
}

function readNote(fields: Fields): string {
  const value = fields['note'] ?? '';
  if (typeof value !== 'string' || value.length > MAX_NOTE_LENGTH) {
    throw new InvalidArguments(
      `"note" must be text of at most ${String(MAX_NOTE_LENGTH)} characters.`,
    );
  }
  return value;
}

function stepsIn(list: readonly unknown[]): number {
  return list.reduce<number>((total, step) => {
    const held = isFields(step)
      ? ['then', 'else', 'body'].flatMap((key) => step[key] ?? [])
      : [];
    return total + 1 + stepsIn(held);
  }, 0);
}

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readEdit(fields: Fields): EditPayload {
  const events = readList(fields, 'events');
  const inputs = readList(fields, 'inputs');
  if (stepsIn(events) > MAX_EDIT_STEPS) {
    throw new InvalidArguments(
      `A proposal holds at most ${String(MAX_EDIT_STEPS)} steps.`,
    );
  }
  const bytes = new TextEncoder().encode(JSON.stringify({ events, inputs }));
  if (bytes.length > MAX_EDIT_BYTES) {
    throw new InvalidArguments('A proposal is at most 900 KiB.');
  }
  const recording = readRecording(fields);
  return { recording, revision: readRevision(fields), events, inputs };
}

function allowedFields(name: ToolName): readonly string[] {
  if (name === 'validate_recording') return VALIDATE_FIELDS;
  if (name === 'update_recording') return UPDATE_FIELDS;
  if (name === 'list_recordings' || name === 'get_editing_guide') return [];
  if (name === 'replay_recording') return REPLAY_FIELDS;
  return name === 'inspect_page' ? INSPECT_FIELDS : RECORDING_FIELDS;
}

function readFields(name: ToolName, raw: unknown): Fields {
  const value: unknown = raw ?? {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidArguments('The arguments must be an object.');
  }
  const fields = value as Fields;
  const unknown = Object.keys(fields).find(
    (key) => !allowedFields(name).includes(key),
  );
  if (unknown !== undefined) {
    throw new InvalidArguments(`Unknown argument "${unknown.slice(0, 40)}".`);
  }
  return fields;
}

function argumentsOf(name: ToolName, fields: Fields): ToolArguments {
  if (name === 'list_recordings' || name === 'get_editing_guide') {
    return { tool: name };
  }
  if (name === 'validate_recording') return { tool: name, ...readEdit(fields) };
  if (name === 'update_recording') {
    return { tool: name, ...readEdit(fields), note: readNote(fields) };
  }
  const recording = readRecording(fields);
  if (name === 'inspect_page') {
    return {
      tool: name,
      recording,
      stopBefore: readStopBefore(fields),
      timing: readTiming(fields),
      inputs: readInputs(fields),
      scope: readScope(fields),
    };
  }
  if (name !== 'replay_recording') return { tool: name, recording };
  return {
    tool: name,
    recording,
    isHeadless: readHeadless(fields),
    timing: readTiming(fields),
    inputs: readInputs(fields),
  };
}

/** The arguments of a call, checked against the tool's input schema. */
export function parseToolArguments(
  name: ToolName,
  raw: unknown,
): ParsedArguments {
  try {
    return { kind: 'valid', args: argumentsOf(name, readFields(name, raw)) };
  } catch (error) {
    if (!(
      error instanceof InvalidArguments || error instanceof InvalidLocator
    )) {
      throw error;
    }
    return { kind: 'invalid', message: error.message };
  }
}
