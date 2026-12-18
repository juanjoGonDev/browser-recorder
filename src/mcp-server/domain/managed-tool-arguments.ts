import type { ToolName } from './tool-definition.ts';
import { InvalidArguments } from './tool-argument-error.ts';

type Fields = Readonly<Record<string, unknown>>;
type ManagedArguments =
  | {
      readonly tool: 'start_managed_replay';
      readonly recording: string;
      readonly maxRepeatBodies: number;
      readonly minimumIntervalMs: number;
      readonly inputs: Fields;
    }
  | {
      readonly tool:
        | 'get_managed_replay_status'
        | 'continue_managed_replay'
        | 'cancel_managed_replay';
      readonly sessionId: string;
    };

interface ManagedLimit {
  readonly name: string;
  readonly fallback: number;
  readonly minimum: number;
  readonly maximum: number;
}

interface ManagedArgumentReaders {
  readonly readRecording: (fields: Fields) => string;
  readonly readInputs: (fields: Fields) => Fields;
  readonly readSessionId: (fields: Fields) => string;
}

const MAX_MANAGED_REPEAT_BODIES = 15;
const MIN_MANAGED_INTERVAL_MS = 60_000;
const MAX_MANAGED_INTERVAL_MS = 86_400_000;
const REPEAT_BODY_LIMIT: ManagedLimit = {
  name: 'maxRepeatBodies',
  fallback: MAX_MANAGED_REPEAT_BODIES,
  minimum: 1,
  maximum: MAX_MANAGED_REPEAT_BODIES,
};
const INTERVAL_LIMIT: ManagedLimit = {
  name: 'minimumIntervalMs',
  fallback: MIN_MANAGED_INTERVAL_MS,
  minimum: MIN_MANAGED_INTERVAL_MS,
  maximum: MAX_MANAGED_INTERVAL_MS,
};

function readManagedLimit(fields: Fields, limit: ManagedLimit): number {
  const value = fields[limit.name] ?? limit.fallback;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < limit.minimum ||
    value > limit.maximum
  ) {
    throw new InvalidArguments(
      `"${limit.name}" must be an integer from ${String(limit.minimum)} through ${String(limit.maximum)}.`,
    );
  }
  return value;
}

export function managedArgumentsOf(
  name: ToolName,
  fields: Fields,
  readers: ManagedArgumentReaders,
): ManagedArguments | null {
  if (name === 'start_managed_replay') {
    return {
      tool: name,
      recording: readers.readRecording(fields),
      maxRepeatBodies: readManagedLimit(fields, REPEAT_BODY_LIMIT),
      minimumIntervalMs: readManagedLimit(fields, INTERVAL_LIMIT),
      inputs: readers.readInputs(fields),
    };
  }
  if (
    name === 'get_managed_replay_status' ||
    name === 'continue_managed_replay' ||
    name === 'cancel_managed_replay'
  ) {
    return { tool: name, sessionId: readers.readSessionId(fields) };
  }
  return null;
}
