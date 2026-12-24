import type { EditorFlow } from './editor-flow.ts';
import type { Handlers } from './intent-handlers.ts';

export type EditorHandlers = Pick<
  Handlers,
  | 'open-editor'
  | 'begin-insert-step'
  | 'delete-step'
  | 'toggle-move'
  | 'move-step'
  | 'edit-step'
  | 'undo'
  | 'save-edits'
  | 'branch-step'
  | 'edit-condition'
  | 'open-inputs'
  | 'input-panel'
  | 'bind-step'
  | 'workflow-step'
  | 'result-step'
>;

/** The intents that mean something on the editor screen. */
export function editorHandlers(editor: EditorFlow): EditorHandlers {
  return {
    'open-editor': () => editor.open(),
    'begin-insert-step': beginInsertStep(editor),
    ...stepEditHandlers(editor),
    'open-inputs': () => {
      editor.change({ kind: 'open-inputs' });
    },
    'input-panel': (intent) => {
      editor.change({ kind: 'panel', action: intent.action });
    },
    'workflow-step': (intent) => {
      editor.change({ kind: 'workflow-step', action: intent.action });
    },
    'result-step': (intent) => {
      if (intent.action === 'preview') return editor.preview();
      editor.change({ kind: 'begin-result' });
      return undefined;
    },
    'bind-step': () => {
      editor.change({ kind: 'begin-bind' });
    },
  };
}

function beginInsertStep(editor: EditorFlow): () => void {
  return () => {
    editor.change({ kind: 'begin-insert-step' });
  };
}

function stepEditHandlers(
  editor: EditorFlow,
): Pick<
  EditorHandlers,
  | 'delete-step'
  | 'toggle-move'
  | 'move-step'
  | 'edit-step'
  | 'undo'
  | 'save-edits'
  | 'branch-step'
  | 'edit-condition'
> {
  return {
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
    'branch-step': (intent) => {
      editor.change({ kind: 'branch-step', action: intent.action });
    },
    'edit-condition': (intent) => {
      editor.change({ kind: 'edit-condition', action: intent.action });
    },
  };
}
