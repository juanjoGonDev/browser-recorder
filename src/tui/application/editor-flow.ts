import type { Recording } from '../../shared/domain/recording.ts';
import type { EditorChange } from '../domain/app-action.ts';
import type { EditableRecording } from '../domain/app-views.ts';
import type { EditorScreen } from '../domain/app-state.ts';
import { stepAt } from '../domain/edit-steps.ts';
import { editedDraft } from '../domain/editor-edits.ts';
import { isDirty } from '../domain/reduce-editor.ts';
import { firstUnansweredDialog } from '../domain/reduce-editor-dialog.ts';
import { placeEvent } from '../domain/insert-step.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { messageOf, type ControllerDeps } from './controller-deps.ts';
import type { LibraryFlow } from './library-flow.ts';

const NO_CHANGES = 'No changes to save.';
const NOT_A_RESULT = 'Select an assert or an extract to preview it.';
const PREVIEWING = 'Running the preview... esc cancels it.';
const PREVIEW_CANCELLED = 'Preview cancelled.';

/** A save that wrote `recording.json` only carries what the file now holds. */
function failureChange(error: unknown): EditorChange {
  const message = messageOf(error);
  const committed = (error as { committed?: EditableRecording } | null)
    ?.committed;
  return committed === undefined
    ? { kind: 'failed', message }
    : { kind: 'partly-saved', opened: committed, message };
}

export interface EditorFlow {
  /** Opens the highlighted Library recording; a load failure stays there. */
  open(): Promise<void>;
  save(): Promise<void>;
  answerDialog(action: 'accept' | 'dismiss'): Promise<void>;
  /** Runs up to the selected assert or extract and shows its result. */
  preview(): Promise<void>;
  /** Enter: applies the open field. */
  submit(): void;
  /** Esc: closes the open field, or leaves, asking first if unsaved. */
  cancel(): Promise<void> | undefined;
  /** Cancels a running preview and settles once it cleaned up. */
  stopPreview(): Promise<void> | undefined;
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
  private previewing: { stop: AbortController; done: Promise<void> } | null =
    null;

  constructor(deps: ControllerDeps, library: LibraryFlow) {
    this.deps = deps;
    this.library = library;
  }

  async open(): Promise<void> {
    const entry = this.library.selectedEntry();
    if (entry === null) return;
    const { store, services } = this.deps;
    try {
      const opened = await services.library.openForEdit(entry.slug);
      store.dispatch({ type: 'editor-opened', opened });
    } catch (error) {
      store.dispatch({ type: 'library-error', message: messageOf(error) });
    }
  }

  /** The base is the recording as opened, so a hand edit since is refused. */
  async save(): Promise<void> {
    const screen = this.screen();
    if (screen === null) return;
    const unanswered = firstUnansweredDialog(screen.draft);
    if (unanswered !== null) {
      this.change({ kind: 'ask-dialog', index: unanswered });
      return;
    }
    if (!isDirty(screen)) {
      this.change({ kind: 'notice', message: NO_CHANGES });
      return;
    }
    try {
      const opened = await this.deps.services.library.saveSteps(
        screen.opened,
        screen.draft,
      );
      this.change({ kind: 'saved', opened });
    } catch (error) {
      this.change(failureChange(error));
    }
  }

  async answerDialog(action: 'accept' | 'dismiss'): Promise<void> {
    if (this.screen()?.mode.kind !== 'dialog-answer') return;
    this.change({ kind: 'answer-dialog', action });
    await this.save();
  }

  async preview(): Promise<void> {
    const screen = this.screen();
    if (screen?.mode.kind !== 'browse') return;
    const { selected } = screen.cursor;
    const kind = stepAt(screen.draft.events, selected)?.kind;
    if (kind !== 'assert' && kind !== 'extract') {
      this.change({ kind: 'failed', message: NOT_A_RESULT });
      return;
    }
    const recording = { ...screen.opened.recording, ...screen.draft };
    const stop = new AbortController();
    const done = this.runPreview(recording, selected, stop.signal);
    this.previewing = { stop, done };
    await done;
    this.previewing = null;
  }

  stopPreview(): Promise<void> | undefined {
    this.previewing?.stop.abort();
    return this.previewing?.done;
  }

  private async runPreview(
    recording: Recording,
    selected: number,
    signal: AbortSignal,
  ): Promise<void> {
    this.change({ kind: 'notice', message: PREVIEWING });
    try {
      const message = await this.deps.services.replay.preview(
        recording,
        selected,
        signal,
      );
      this.change({ kind: 'notice', message });
    } catch (error) {
      this.change(
        signal.aborted
          ? { kind: 'notice', message: PREVIEW_CANCELLED }
          : { kind: 'failed', message: messageOf(error) },
      );
    }
  }

  /** The loader's verdict comes first: a refused form stays open. */
  submit(): void {
    const screen = this.screen();
    if (screen?.mode.kind === 'insert-step') {
      this.submitInsertStep(screen);
      return;
    }
    const message = this.refusal();
    if (message === null) this.change({ kind: 'apply-edit' });
    else this.change({ kind: 'failed', message });
  }

  private submitInsertStep(screen: EditorScreen): void {
    if (screen.mode.kind !== 'insert-step') return;
    let event: unknown;
    try {
      event = JSON.parse(screen.mode.input.value);
    } catch {
      this.change({
        kind: 'insert-error',
        message: 'Enter a complete recording event as JSON.',
      });
      return;
    }
    const placement = placeEvent(
      screen.draft.events,
      screen.cursor.selected,
      event,
    );
    if (placement === null) {
      this.change({
        kind: 'insert-error',
        message: 'Select a step to insert after.',
      });
      return;
    }
    const candidate = {
      ...screen.opened.recording,
      ...screen.draft,
      events: placement.events,
    };
    const message = this.deps.services.library.check(candidate);
    if (message !== null) {
      this.change({ kind: 'insert-error', message });
      return;
    }
    this.change({ kind: 'insert-step', event: event as RecordingEvent });
  }

  cancel(): Promise<void> | undefined {
    const screen = this.screen();
    if (screen === null) return undefined;
    if (screen.mode.kind !== 'browse') this.change({ kind: 'close-mode' });
    else if (isDirty(screen)) this.change({ kind: 'request-discard' });
    else return this.library.show();
    return undefined;
  }

  /** Answers the open question: discard the draft, or delete an `if`. */
  answerDiscard(isYes: boolean): Promise<void> | undefined {
    if (this.screen()?.mode.kind === 'confirm-delete') {
      this.change({ kind: 'confirm-delete', isYes });
      return undefined;
    }
    if (isYes) return this.library.show();
    this.change({ kind: 'close-mode' });
    return undefined;
  }

  change(change: EditorChange): void {
    this.deps.store.dispatch({ type: 'editor', change });
  }

  private refusal(): string | null {
    const screen = this.screen();
    const edited = screen === null ? null : editedDraft(screen);
    if (screen === null || edited === null) return null;
    if (!edited.isValid || edited.value === screen.draft) return null;
    const recording = { ...screen.opened.recording, ...edited.value };
    return this.deps.services.library.check(recording);
  }

  private screen(): EditorScreen | null {
    const { screen } = this.deps.store.getState();
    return screen.kind === 'editor' ? screen : null;
  }
}
