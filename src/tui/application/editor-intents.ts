import type { EditorFlow } from './editor-flow.ts';
import type { Handlers } from './intent-handlers.ts';

export type EditorHandlers = Pick<
  Handlers,
  | 'open-editor'
  | 'delete-step'
  | 'toggle-move'
  | 'move-step'
  | 'edit-step'
  | 'undo'
  | 'save-edits'
>;

/** The intents that mean something on the editor screen. */
export function editorHandlers(editor: EditorFlow): EditorHandlers {
  return {
    'open-editor': () => editor.open(),
    'delete-step': () => {
      editor.change({ kind: 'delete-step' });
    },
    'toggle-move': () => {
      editor.change({ kind: 'toggle-move' });
    },
    'move-step': (intent) => {
      editor.change({ kind: 'move-step', delta: intent.delta });
    },
    'edit-step': (intent) => {
      editor.change({ kind: 'begin-edit', target: intent.target });
    },
    undo: () => {
      editor.change({ kind: 'undo' });
    },
    'save-edits': () => editor.save(),
  };
}
