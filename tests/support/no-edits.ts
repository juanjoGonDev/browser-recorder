import type { RecordingEdits } from '../../src/script-library/application/recording-edits.ts';

/** A history that is always empty, for a screen that never lists changes. */
export const NO_EDITS: Pick<RecordingEdits, 'changes' | 'restore'> = {
  changes: () => Promise.resolve([]),
  restore: () => Promise.resolve({ revision: 'r' }),
};
