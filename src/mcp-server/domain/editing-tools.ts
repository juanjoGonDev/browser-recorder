import { DEFINITIONS } from './step-schemas.ts';
import {
  RECORDING_ARGUMENT,
  RECORDING_INPUT,
  TEXT,
  type ObjectSchema,
  type ToolDefinition,
} from './tool-definition.ts';

export const MAX_NOTE_LENGTH = 200;

const LINES = { type: 'array', items: TEXT };

const DIFF = {
  type: 'object',
  description:
    'Added (+), removed (-) and changed or moved (~) steps as described rows, at most 200; values are never shown.',
  properties: {
    lines: LINES,
    changed: { type: 'integer', description: 'How many steps differ.' },
  },
  required: ['lines', 'changed'],
};

const PROBLEM = {
  type: 'object',
  properties: { path: TEXT, message: TEXT },
  required: ['path', 'message'],
};

const REVISION = {
  ...TEXT,
  description: 'The "revision" get_recording returned: the version you edited.',
};

function editInput(hasNote: boolean): ObjectSchema {
  const properties = {
    recording: RECORDING_ARGUMENT,
    revision: REVISION,
    events: {
      type: 'array',
      description:
        'The complete step tree, as get_recording returned it and changed. Keep { "masked": ... } placeholders to keep a hidden value. "index" is only a hint for the diff.',
      items: { $ref: '#/$defs/Step' },
    },
    inputs: {
      type: 'array',
      description: 'The complete input declarations.',
      items: { $ref: '#/$defs/InputDeclaration' },
    },
    ...(hasNote
      ? {
          note: {
            ...TEXT,
            maxLength: MAX_NOTE_LENGTH,
            description: 'Why, for the history the owner sees.',
          },
        }
      : {}),
  };
  return {
    type: 'object',
    properties,
    required: ['recording', 'revision', 'events', 'inputs'],
    additionalProperties: false,
    $defs: DEFINITIONS,
  };
}

const PAYLOAD_RULES =
  'Replaces the steps and inputs as a whole (at most 900 KiB and 2000 steps); name, start URL, browser and certificate stay. A step is checked strictly: known fields only, http and https URLs only, pages opened before they are used. A refusal lists up to 20 problems with their field paths; an invalid or stale call is a tool error that still carries them. Needs the "Edit" permission.';

const VALIDATE_RECORDING: ToolDefinition = {
  name: 'validate_recording',
  title: 'Validate a proposed change',
  description: `Checks a proposed "events" and "inputs" against the recording at "revision" without writing anything: resolves masked placeholders, runs every check update_recording runs and renders the script. Returns "isValid", the problems, warnings (such as a masked value no longer used) and a "diff". ${PAYLOAD_RULES}`,
  permissions: ['edit'],
  inputSchema: editInput(false),
  outputSchema: {
    type: 'object',
    properties: {
      isValid: { type: 'boolean' },
      revision: { ...TEXT, description: 'The current revision.' },
      problems: { type: 'array', items: PROBLEM },
      warnings: LINES,
      diff: DIFF,
    },
    required: ['isValid', 'revision', 'problems', 'warnings', 'diff'],
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

const UPDATE_RECORDING: ToolDefinition = {
  name: 'update_recording',
  title: 'Update a recording',
  description: `Validates like validate_recording and, when the recording is still at "revision", keeps its previous version in the history and writes the new steps and inputs and a regenerated script. A recording that changed meanwhile is refused as stale with its current revision: read it again. Returns the new "revision", the warnings and the "diff". ${PAYLOAD_RULES}`,
  permissions: ['edit'],
  inputSchema: editInput(true),
  outputSchema: {
    type: 'object',
    properties: {
      revision: { ...TEXT, description: 'The revision just written.' },
      warnings: LINES,
      diff: DIFF,
    },
    required: ['revision', 'warnings', 'diff'],
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
};

const UNDO_LAST_CHANGE: ToolDefinition = {
  name: 'undo_last_change',
  title: 'Undo your last change',
  description:
    'Puts back the steps, inputs and duration from before this client\'s newest change to the recording that was not undone, only while the recording is still at the revision that change produced; otherwise it is refused and the owner can restore any version in the TUI. An undo is itself kept in the history; repeating it walks back through this client\'s earlier changes. Needs the "Edit" permission.',
  permissions: ['edit'],
  inputSchema: RECORDING_INPUT,
  outputSchema: {
    type: 'object',
    properties: {
      revision: { ...TEXT, description: 'The revision just written.' },
      diff: DIFF,
    },
    required: ['revision', 'diff'],
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
};

export const EDITING_TOOLS: readonly ToolDefinition[] = [
  VALIDATE_RECORDING,
  UPDATE_RECORDING,
  UNDO_LAST_CHANGE,
];
