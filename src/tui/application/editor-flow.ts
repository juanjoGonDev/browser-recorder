import type { EditorChange } from '../domain/app-action.ts';
import type { EditorScreen } from '../domain/app-state.ts';
import { isDirty } from '../domain/reduce-editor.ts';
import { messageOf, type ControllerDeps } from './controller-deps.ts';
import type { LibraryFlow } from './library-flow.ts';

const NO_CHANGES = 'No changes to save.';

export interface EditorFlow {
  /** Opens the highlighted Library recording; a load failure stays there. */
  open(): Promise<void>;
  save(): Promise<void>;
  /** Enter: applies the open field. */
  submit(): void;
  /** Esc: closes the open field, or leaves, asking first if unsaved. */
  cancel(): Promise<void> | undefined;
  answerDiscard(isYes: boolean): Promise<void> | undefined;
  /** Any EditorChange the reducer handles on its own. */
  change(change: EditorChange): void;
}

export function createEditorFlow(
  deps: ControllerDeps,
  library: LibraryFlow,
): EditorFlow {
  return new StoreEditorFlow(deps, library);
}

class StoreEditorFlow implements EditorFlow {
  private readonly deps: ControllerDeps;
  private readonly library: LibraryFlow;

  constructor(deps: ControllerDeps, library: LibraryFlow) {
    this.deps = deps;
    this.library = library;
  }

  async open(): Promise<void> {
    const entry = this.library.selectedEntry();
    if (entry === null) return;
    const { store, services } = this.deps;
    try {
      const recording = await services.library.load(entry.slug);
      store.dispatch({ type: 'editor-opened', recording });
    } catch (error) {
      store.dispatch({ type: 'library-error', message: messageOf(error) });
    }
  }

  /** The base is the recording as opened, so a hand edit since is refused. */
  async save(): Promise<void> {
    const screen = this.screen();
    if (screen === null) return;
    if (!isDirty(screen)) {
      this.change({ kind: 'notice', message: NO_CHANGES });
      return;
    }
    try {
      const recording = await this.deps.services.library.saveSteps(
        screen.recording,
        screen.draft,
      );
      this.change({ kind: 'saved', recording });
    } catch (error) {
      this.change({ kind: 'failed', message: messageOf(error) });
    }
  }

  submit(): void {
    this.change({ kind: 'apply-edit' });
  }

  cancel(): Promise<void> | undefined {
    const screen = this.screen();
    if (screen === null) return undefined;
    if (screen.mode.kind !== 'browse') this.change({ kind: 'close-mode' });
    else if (isDirty(screen)) this.change({ kind: 'request-discard' });
    else return this.library.show();
    return undefined;
  }

  answerDiscard(isYes: boolean): Promise<void> | undefined {
    if (isYes) return this.library.show();
    this.change({ kind: 'close-mode' });
    return undefined;
  }

  change(change: EditorChange): void {
    this.deps.store.dispatch({ type: 'editor', change });
  }

  private screen(): EditorScreen | null {
    const { screen } = this.deps.store.getState();
    return screen.kind === 'editor' ? screen : null;
  }
}
