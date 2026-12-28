import { DEFINITIONS } from './step-schemas.ts';
import {
  READING,
  RECORDING_ARGUMENT,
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
      schemaVersion: { enum: [2, 3, 4] },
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

const SCOPE_LOCATOR = {
  description:
    'Reads only inside the element this locator finds, instead of the whole page. Data, never code.',
  oneOf: [
    {
      type: 'object',
      properties: { kind: { const: 'css' }, selector: TEXT },
      required: ['kind', 'selector'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: { kind: { const: 'test-id' }, testId: TEXT },
      required: ['kind', 'testId'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: { kind: { const: 'role' }, role: TEXT, name: TEXT },
      required: ['kind', 'role', 'name'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        kind: { enum: ['label', 'placeholder', 'text'] },
        text: TEXT,
      },
      required: ['kind', 'text'],
      additionalProperties: false,
    },
  ],
};

const INSPECTED_ELEMENT = {
  type: 'object',
  properties: {
    tag: TEXT,
    role: TEXT,
    name: TEXT,
    text: TEXT,
    testId: NULLABLE_TEXT,
    isDisabled: { type: 'boolean' },
    data: { type: 'array', items: { type: 'object' } },
    locators: {
      type: 'array',
      description: 'Ways to find it, with how many elements each finds now.',
      items: { type: 'object' },
    },
  },
};

const INSPECT_PAGE: ToolDefinition = {
  name: 'inspect_page',
  title: 'Inspect the page before a step',
  description:
    'Replays the recording headless up to, but not including, the step "stopBefore" (counted from 0 as describe_recording shows it), then reads the page and stops: that step never runs. Returns an accessibility snapshot, interactive candidates with suggested locators and how many elements each finds, and groups of three or more similar visible siblings (such as the slots of a calendar). Typed values, field contents and URL queries are never included. Steps before the stop really run on the site, like replay_recording; "inputs" and "timing" work the same. "isReached": false says why the page never showed up (skipped, failed, cancelled, never-ran). Shares the one-replay-at-a-time limit of replay_recording and leaves no run behind. Needs the "Edit" and "Replay" permissions.',
  permissions: ['edit', 'replay'],
  inputSchema: {
    type: 'object',
    properties: {
      recording: RECORDING_ARGUMENT,
      stopBefore: {
        type: 'integer',
        minimum: 0,
        description: 'The step to stop before, counted from 0 in run order.',
      },
      inputs: {
        type: 'object',
        description:
          'Values for the recording inputs by name, as in replay_recording.',
      },
      timing: {
        type: 'string',
        enum: ['recorded', 'human'],
        default: 'recorded',
        description:
          'Keep the recorded pauses, or use human-like random pauses.',
      },
      scope: SCOPE_LOCATOR,
    },
    required: ['recording', 'stopBefore'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      isReached: { type: 'boolean' },
      step: { type: 'integer' },
      url: { ...TEXT, description: 'Origin and path only.' },
      isScoped: { type: 'boolean' },
      snapshot: {
        ...TEXT,
        description: 'An accessibility snapshot without field contents.',
      },
      candidates: { type: 'array', items: INSPECTED_ELEMENT },
      groups: { type: 'array', items: { type: 'object' } },
      reason: { enum: ['skipped', 'failed', 'cancelled', 'never-ran'] },
      message: TEXT,
      failedStep: { type: ['object', 'null'] },
    },
    required: ['isReached', 'step'],
  },
  // The steps before the stop click and submit on real sites, like a replay.
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true,
  },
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
  INSPECT_PAGE,
  GET_EDITING_GUIDE,
];
