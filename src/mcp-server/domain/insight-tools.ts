import { DEFINITIONS } from './step-schemas.ts';
import {
  READING,
  RECORDING_INPUT,
  TEXT,
  NULLABLE_TEXT,
  type ToolDefinition,
} from './tool-definition.ts';

const GET_RECORDING: ToolDefinition = {
  name: 'get_recording',
  title: 'Read a recording in full',
  description:
    'Returns the whole step tree of one recording as stored: every step numbered in run order, with its locators, conditions, loops, pick-first checks and inputs, and the "revision" it was read at. Typed text of ordinary fields is included. Passwords, sensitive inputs and URL queries are replaced by { "masked": "<step>/<field>" } placeholders. Call get_editing_guide first. Needs the "Edit" permission.',
  permissions: ['edit'],
  inputSchema: RECORDING_INPUT,
  outputSchema: {
    type: 'object',
    properties: {
      slug: TEXT,
      name: TEXT,
      revision: {
        ...TEXT,
        description: '16 hex characters: the content this view was read at.',
      },
      schemaVersion: { enum: [2, 3] },
      startUrl: NULLABLE_TEXT,
      inputs: {
        type: 'array',
        items: { $ref: '#/$defs/InputDeclaration' },
      },
      durationMs: { type: 'number' },
      events: { type: 'array', items: { $ref: '#/$defs/Step' } },
    },
    required: [
      'slug',
      'name',
      'revision',
      'schemaVersion',
      'startUrl',
      'inputs',
      'durationMs',
      'events',
    ],
    $defs: DEFINITIONS,
  },
  annotations: READING,
};

const GET_EDITING_GUIDE: ToolDefinition = {
  name: 'get_editing_guide',
  title: 'Get the editing guide',
  description:
    'Returns a guide to the recording model: every kind of step with an example, predicates and candidate checks, date formats, inputs and templates, pick-first and repeat, masked placeholders, revisions, the inspect-then-edit workflow and locator practice. Read it before reasoning about a change to a recording. Needs the "Read" permission.',
  permissions: ['read'],
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  outputSchema: {
    type: 'object',
    properties: { guide: { ...TEXT, description: 'Markdown.' } },
    required: ['guide'],
  },
  annotations: READING,
};

export const INSIGHT_TOOLS: readonly ToolDefinition[] = [
  GET_RECORDING,
  GET_EDITING_GUIDE,
];
