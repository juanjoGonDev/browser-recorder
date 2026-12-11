import type { McpPermission } from './client-permissions.ts';

export type ToolName =
  | 'list_recordings'
  | 'describe_recording'
  | 'replay_recording'
  | 'get_last_run';

/** A JSON Schema whose root is an object, as MCP requires for tools. */
export interface ObjectSchema {
  readonly type: 'object';
  readonly [keyword: string]: unknown;
}

/** The protocol's hint names, kept verbatim. */
export type ToolAnnotations = Readonly<
  Record<
    'readOnlyHint' | 'destructiveHint' | 'idempotentHint' | 'openWorldHint',
    boolean
  >
>;

/** A tool as `tools/list` shows it. */
export interface ListedTool {
  readonly name: ToolName;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: ObjectSchema;
  readonly outputSchema: ObjectSchema;
  readonly annotations: ToolAnnotations;
}

export interface ToolDefinition extends ListedTool {
  /** The grants a client needs to call it: every one of them. */
  readonly permissions: readonly McpPermission[];
}

const NULLABLE_TEXT = { type: ['string', 'null'] };
const TEXT = { type: 'string' };
const RECORDING_ARGUMENT = {
  type: 'string',
  description:
    'The name or the slug of a recording, as list_recordings shows it.',
};

const STEP = {
  type: 'object',
  properties: { index: { type: 'integer' }, kind: TEXT, target: TEXT },
  required: ['index', 'kind', 'target'],
};

/** The proposal's shared run result, version 1. */
const RUN_RESULT = {
  type: 'object',
  properties: {
    schemaVersion: { const: 1 },
    runId: NULLABLE_TEXT,
    slug: TEXT,
    name: TEXT,
    status: { enum: ['succeeded', 'failed', 'cancelled'] },
    startedAt: TEXT,
    durationMs: { type: 'number' },
    output: { type: ['object', 'null'] },
    warnings: { type: 'array', items: TEXT },
    error: {
      oneOf: [
        { type: 'null' },
        {
          type: 'object',
          properties: {
            code: {
              enum: ['step-failed', 'blocked', 'replay-failed', 'cancelled'],
            },
            message: TEXT,
            step: { oneOf: [{ type: 'null' }, STEP] },
          },
          required: ['code', 'message', 'step'],
        },
      ],
    },
    runFolder: NULLABLE_TEXT,
  },
  required: [
    'schemaVersion',
    'runId',
    'slug',
    'name',
    'status',
    'startedAt',
    'durationMs',
    'output',
    'warnings',
    'error',
    'runFolder',
  ],
};

const RECORDING_INPUT: ObjectSchema = {
  type: 'object',
  properties: { recording: RECORDING_ARGUMENT },
  required: ['recording'],
  additionalProperties: false,
};

const READING: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const LIST_RECORDINGS: ToolDefinition = {
  name: 'list_recordings',
  title: 'List recordings',
  description:
    'Lists the saved browser recordings with their slug, name, step count and creation time. Needs the "Read" permission.',
  permissions: ['read'],
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  outputSchema: {
    type: 'object',
    properties: {
      recordings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            slug: TEXT,
            name: NULLABLE_TEXT,
            isReadable: { type: 'boolean' },
            stepCount: { type: ['integer', 'null'] },
            createdAt: NULLABLE_TEXT,
          },
          required: ['slug', 'name', 'isReadable', 'stepCount', 'createdAt'],
        },
      },
    },
    required: ['recordings'],
  },
  annotations: READING,
};

const DESCRIBE_RECORDING: ToolDefinition = {
  name: 'describe_recording',
  title: 'Describe a recording',
  description:
    'Describes one recording: each step with its kind and what it acts on. Typed values, passwords and URL queries are never included. Needs the "Read" permission.',
  permissions: ['read'],
  inputSchema: RECORDING_INPUT,
  outputSchema: {
    type: 'object',
    properties: {
      slug: TEXT,
      name: TEXT,
      startUrl: NULLABLE_TEXT,
      stepCount: { type: 'integer' },
      steps: { type: 'array', items: STEP },
      isTruncated: { type: 'boolean' },
    },
    required: ['slug', 'name', 'startUrl', 'stepCount', 'steps', 'isTruncated'],
  },
  annotations: READING,
};

const REPLAY_RECORDING: ToolDefinition = {
  name: 'replay_recording',
  title: 'Replay a recording',
  description:
    'Replays one recording in a real browser and waits until it ends. A replay that ran is not a tool error: read "status" (succeeded, failed or cancelled), "error" and "runFolder". One replay runs at a time per server process; each client starts its own server. Needs the "Replay" permission.',
  permissions: ['replay'],
  inputSchema: {
    type: 'object',
    properties: {
      recording: RECORDING_ARGUMENT,
      headless: {
        type: 'boolean',
        default: false,
        description: 'Run without a visible browser window.',
      },
      timing: {
        type: 'string',
        enum: ['recorded', 'human'],
        default: 'recorded',
        description:
          'Keep the recorded pauses, or use human-like random pauses.',
      },
    },
    required: ['recording'],
    additionalProperties: false,
  },
  outputSchema: { ...RUN_RESULT, type: 'object' },
  // A replay clicks and submits on real sites: assume it changes things.
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true,
  },
};

const GET_LAST_RUN: ToolDefinition = {
  name: 'get_last_run',
  title: 'Get the last run',
  description:
    'Returns the result of the latest saved replay of a recording, or "run": null when it never ran. Needs the "Read" permission.',
  permissions: ['read'],
  inputSchema: RECORDING_INPUT,
  outputSchema: {
    type: 'object',
    properties: { run: { oneOf: [{ type: 'null' }, RUN_RESULT] } },
    required: ['run'],
  },
  annotations: READING,
};

export const TOOLS: readonly ToolDefinition[] = [
  LIST_RECORDINGS,
  DESCRIBE_RECORDING,
  REPLAY_RECORDING,
  GET_LAST_RUN,
];

export function findTool(name: unknown): ToolDefinition | null {
  return TOOLS.find((tool) => tool.name === name) ?? null;
}

/** What `tools/list` returns: the permissions are the server's business. */
export function listedTools(): readonly ListedTool[] {
  return TOOLS.map(({ permissions: _permissions, ...listed }) => listed);
}
