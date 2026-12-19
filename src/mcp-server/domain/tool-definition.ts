import type { McpPermission } from './client-permissions.ts';

export type ToolName =
  | 'list_recordings'
  | 'describe_recording'
  | 'replay_recording'
  | 'get_last_run'
  | 'get_recording'
  | 'inspect_page'
  | 'get_editing_guide'
  | 'validate_recording'
  | 'update_recording'
  | 'undo_last_change'
  | 'clone_recording'
  | 'start_managed_replay'
  | 'get_managed_replay_status'
  | 'continue_managed_replay'
  | 'cancel_managed_replay';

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

export const NULLABLE_TEXT = { type: ['string', 'null'] };
export const TEXT = { type: 'string' };
export const RECORDING_ARGUMENT = {
  type: 'string',
  description:
    'The name or the slug of a recording, as list_recordings shows it.',
};

export const RECORDING_INPUT: ObjectSchema = {
  type: 'object',
  properties: { recording: RECORDING_ARGUMENT },
  required: ['recording'],
  additionalProperties: false,
};

export const READING: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
