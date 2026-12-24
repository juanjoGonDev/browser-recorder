export type TextEdit =
  | { readonly kind: 'insert'; readonly text: string }
  | { readonly kind: 'backspace' }
  | { readonly kind: 'clear-line' }
  | { readonly kind: 'move'; readonly direction: 'left' | 'right' };

/** What a key does to the open condition form. */
export type ConditionAction =
  'previous' | 'next' | 'cycle-back' | 'cycle-forward' | 'add' | 'remove';

/** `wrap` in an `if`, `unwrap` an `if`, or send to the `other` branch. */
export type BranchAction = 'wrap' | 'unwrap' | 'other';

/** What `f` and `l` do to the selected step. */
export type WorkflowAction = 'pick' | 'repeat';

/** What a key does in the list of inputs. */
export type PanelAction = 'add' | 'edit' | 'delete';

export type MenuTarget =
  | 'main-menu'
  | 'library'
  | 'new-recording'
  | 'certificates'
  | 'mcp'
  | 'changes';

/**
 * What a key press means on the current screen. `keymap(state, key)` returns
 * one (or `null`); the controller executes it against `AppServices` and
 * dispatches the resulting `AppAction`s. Pure state changes (moving a
 * selection, editing text) are reduced directly.
 */
export type Intent =
  | { readonly kind: 'quit' }
  | { readonly kind: 'retry-setup' }
  | { readonly kind: 'open'; readonly target: MenuTarget }
  | { readonly kind: 'move-selection'; readonly delta: number }
  | { readonly kind: 'page-selection'; readonly direction: 'up' | 'down' }
  | { readonly kind: 'activate' }
  | { readonly kind: 'switch-field' }
  | { readonly kind: 'cycle-option'; readonly delta: number }
  | { readonly kind: 'edit-text'; readonly edit: TextEdit }
  | { readonly kind: 'submit' }
  | { readonly kind: 'cancel' }
  | { readonly kind: 'stop-recording' }
  | { readonly kind: 'request-discard' }
  | { readonly kind: 'toggle-pause' }
  | { readonly kind: 'request-restart' }
  | { readonly kind: 'answer-confirm'; readonly isYes: boolean }
  | {
      readonly kind: 'respond-dialog';
      readonly action: 'accept' | 'dismiss';
    }
  | { readonly kind: 'replay-selected' }
  | { readonly kind: 'toggle-timing' }
  | { readonly kind: 'show-timeline' }
  | { readonly kind: 'begin-import' }
  | { readonly kind: 'begin-rename' }
  | { readonly kind: 'begin-delete' }
  | { readonly kind: 'begin-browser-change' }
  | { readonly kind: 'begin-certificate-assign' }
  | { readonly kind: 'cancel-replay' }
  | { readonly kind: 'open-editor' }
  | { readonly kind: 'begin-insert-step' }
  | { readonly kind: 'delete-step' }
  | { readonly kind: 'toggle-move' }
  | { readonly kind: 'move-step'; readonly delta: -1 | 1 }
  | { readonly kind: 'edit-step'; readonly target: 'value' | 'pause' }
  | { readonly kind: 'undo' }
  | { readonly kind: 'save-edits' }
  | {
      readonly kind: 'toggle-grant';
      readonly permission: 'read' | 'replay' | 'edit';
    }
  | { readonly kind: 'revoke-client' }
  | { readonly kind: 'begin-forget' }
  | { readonly kind: 'show-connect' }
  | { readonly kind: 'show-changes' }
  | { readonly kind: 'begin-restore' }
  | { readonly kind: 'branch-step'; readonly action: BranchAction }
  | { readonly kind: 'edit-condition'; readonly action: ConditionAction }
  | { readonly kind: 'open-inputs' }
  | { readonly kind: 'input-panel'; readonly action: PanelAction }
  | { readonly kind: 'bind-step' }
  | { readonly kind: 'result-step'; readonly action: 'add' | 'preview' }
  | { readonly kind: 'workflow-step'; readonly action: WorkflowAction };
