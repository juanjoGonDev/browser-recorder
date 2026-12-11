import type { RecordingEditor } from '../../src/mcp-server/application/ports/recording-editor.ts';

const UNUSED = (): Promise<never> => Promise.reject(new Error('unused'));

/** A `RecordingEditor` for tests that never edit. */
export const unusedEditor: RecordingEditor = {
  validate: UNUSED,
  update: UNUSED,
  undo: UNUSED,
};
