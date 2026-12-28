import type { RecordingEventKind } from '../../src/shared/domain/recording-event.ts';

const KINDS: Readonly<Record<RecordingEventKind, true>> = {
  goto: true,
  'wait-for-url': true,
  reload: true,
  'go-back': true,
  'go-forward': true,
  'page-closed': true,
  click: true,
  dblclick: true,
  hover: true,
  check: true,
  fill: true,
  'select-option': true,
  press: true,
  scroll: true,
  'drag-and-drop': true,
  'set-input-files': true,
  dialog: true,
  'page-opened': true,
  if: true,
  'pick-first': true,
  repeat: true,
  assert: true,
  extract: true,
};

/** Every step kind of the model; adding one without a line here fails to compile. */
export const STEP_KINDS = Object.keys(KINDS) as RecordingEventKind[];
