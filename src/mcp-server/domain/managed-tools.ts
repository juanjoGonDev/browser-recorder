import {
  RECORDING_ARGUMENT,
  READING,
  TEXT,
  type ToolDefinition,
} from './tool-definition.ts';

const CONTROL_ARGUMENTS = {
  type: 'object',
  properties: { sessionId: TEXT },
  required: ['sessionId'],
  additionalProperties: false,
} as const;

const STEP_COUNTS = {
  type: 'object',
  properties: {
    total: { type: 'integer' },
    done: { type: 'integer' },
    skipped: { type: 'integer' },
    notRun: { type: 'integer' },
  },
  required: ['total', 'done', 'skipped', 'notRun'],
} as const;

const SESSION_STATUS = {
  type: 'object',
  properties: {
    sessionId: TEXT,
    recordingSlug: TEXT,
    status: { enum: ['running', 'paused', 'succeeded', 'failed', 'cancelled'] },
    pausedStep: { type: ['integer', 'null'] },
    steps: STEP_COUNTS,
  },
  required: ['sessionId', 'recordingSlug', 'status', 'pausedStep', 'steps'],
} as const;

const CONTROL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
} as const;

export const CLONE_RECORDING: ToolDefinition = {
  name: 'clone_recording',
  title: 'Clone a recording',
  description:
    'Creates a separately named copy. Returns only the clone slug, name and step count; the source remains unchanged. Needs the "Edit" permission.',
  permissions: ['edit'],
  inputSchema: {
    type: 'object',
    properties: { recording: RECORDING_ARGUMENT, name: TEXT },
    required: ['recording', 'name'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: { slug: TEXT, name: TEXT, stepCount: { type: 'integer' } },
    required: ['slug', 'name', 'stepCount'],
  },
  annotations: CONTROL_ANNOTATIONS,
};

export const START_MANAGED_REPLAY: ToolDefinition = {
  name: 'start_managed_replay',
  title: 'Start a guarded, managed replay',
  description:
    'Starts a visible replay with human timing. Every repeat must have retryWhen and fail on exhaustion. Defaults: at most 15 repeat bodies total, at least 60 seconds between them, then pause on a matched repeat for human review. The one-minute interval is conservative; it is not a guarantee or certification of the site’s rate limit. Continuing resumes remaining recorded steps, so review them before continuing. Needs the "Replay" permission.',
  permissions: ['replay'],
  inputSchema: {
    type: 'object',
    properties: {
      recording: RECORDING_ARGUMENT,
      maxRepeatBodies: {
        type: 'integer',
        minimum: 1,
        maximum: 15,
        default: 15,
      },
      minimumIntervalMs: {
        type: 'integer',
        minimum: 60_000,
        maximum: 86_400_000,
        default: 60_000,
      },
      inputs: { type: 'object' },
    },
    required: ['recording'],
    additionalProperties: false,
  },
  outputSchema: SESSION_STATUS,
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true,
  },
};

export const GET_MANAGED_REPLAY_STATUS: ToolDefinition = {
  name: 'get_managed_replay_status',
  title: 'Get managed replay status',
  description:
    'Returns only a session ID, recording slug, state, paused step and step counts. Needs the "Replay" permission.',
  permissions: ['replay'],
  inputSchema: CONTROL_ARGUMENTS,
  outputSchema: SESSION_STATUS,
  annotations: READING,
};

export const CONTINUE_MANAGED_REPLAY: ToolDefinition = {
  name: 'continue_managed_replay',
  title: 'Continue a managed replay',
  description:
    'Resumes a session paused for human review. Remaining recorded steps will run; inspect them first. Needs the "Replay" permission.',
  permissions: ['replay'],
  inputSchema: CONTROL_ARGUMENTS,
  outputSchema: SESSION_STATUS,
  annotations: CONTROL_ANNOTATIONS,
};

export const CANCEL_MANAGED_REPLAY: ToolDefinition = {
  name: 'cancel_managed_replay',
  title: 'Cancel a managed replay',
  description:
    'Stops the replay and waits for its temporary browser profile to be released. Needs the "Replay" permission.',
  permissions: ['replay'],
  inputSchema: CONTROL_ARGUMENTS,
  outputSchema: SESSION_STATUS,
  annotations: {
    ...CONTROL_ANNOTATIONS,
    destructiveHint: true,
  },
};

export const MANAGED_TOOLS: readonly ToolDefinition[] = [
  CLONE_RECORDING,
  START_MANAGED_REPLAY,
  GET_MANAGED_REPLAY_STATUS,
  CONTINUE_MANAGED_REPLAY,
  CANCEL_MANAGED_REPLAY,
];
