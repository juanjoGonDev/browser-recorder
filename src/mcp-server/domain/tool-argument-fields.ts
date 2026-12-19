import type { ToolName } from './tool-definition.ts';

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
const CLONE_FIELDS: readonly string[] = ['recording', 'name'];
const MANAGED_REPLAY_FIELDS: readonly string[] = [
  'recording',
  'maxRepeatBodies',
  'minimumIntervalMs',
  'inputs',
];
const SESSION_FIELDS: readonly string[] = ['sessionId'];
const VALIDATE_FIELDS: readonly string[] = [
  'recording',
  'revision',
  'events',
  'inputs',
];
const UPDATE_FIELDS: readonly string[] = [...VALIDATE_FIELDS, 'note'];

const FIELDS_BY_TOOL = new Map<ToolName, readonly string[]>([
  ['validate_recording', VALIDATE_FIELDS],
  ['update_recording', UPDATE_FIELDS],
  ['list_recordings', []],
  ['get_editing_guide', []],
  ['replay_recording', REPLAY_FIELDS],
  ['clone_recording', CLONE_FIELDS],
  ['start_managed_replay', MANAGED_REPLAY_FIELDS],
  ['get_managed_replay_status', SESSION_FIELDS],
  ['continue_managed_replay', SESSION_FIELDS],
  ['cancel_managed_replay', SESSION_FIELDS],
  ['inspect_page', INSPECT_FIELDS],
]);

export function allowedFields(name: ToolName): readonly string[] {
  return FIELDS_BY_TOOL.get(name) ?? RECORDING_FIELDS;
}
