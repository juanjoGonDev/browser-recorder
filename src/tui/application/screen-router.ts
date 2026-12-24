import type { Intent } from '../domain/intent.ts';
import type { AppStore } from './app-store.ts';
import type { CertificatesFlow } from './certificates-flow.ts';
import type { ChangesFlow } from './changes-flow.ts';
import type { EditorFlow } from './editor-flow.ts';
import type { LibraryFlow } from './library-flow.ts';
import type { McpFlow } from './mcp-flow.ts';
import type { RecordingFlow } from './recording-flow.ts';
import type { ReplayFlow } from './replay-flow.ts';

export interface ScreenFlows {
  readonly certificates: CertificatesFlow;
  readonly editor: EditorFlow;
  readonly library: LibraryFlow;
  readonly recording: RecordingFlow;
  readonly mcp: McpFlow;
  readonly changes: ChangesFlow;

  readonly replay: ReplayFlow;
}

export interface ScreenRouter {
  /** Enter: saves what the open screen or mode edits. */
  submit(): Promise<void>;
  /** Esc: leaves the open mode or screen. */
  cancel(): Promise<void> | undefined;
  /** The one key that still acts while busy: Esc stops a preview. */
  halt(intent: Intent): Promise<void> | undefined;
  /** Stops the replay and the preview, and settles once both cleaned up. */
  stopRuns(): Promise<void>;
  /** An answer to the open yes/no prompt. */
  answerConfirm(isYes: boolean): Promise<void>;
  respondToDialog(action: 'accept' | 'dismiss'): Promise<void> | undefined;
  /** Last resort: shows an unexpected failure where the user is looking. */
  report(message: string): void;
}

export function createScreenRouter(
  store: AppStore,
  flows: ScreenFlows,
): ScreenRouter {
  return new StoreScreenRouter(store, flows);
}

class StoreScreenRouter implements ScreenRouter {
  private readonly store: AppStore;
  private readonly flows: ScreenFlows;

  constructor(store: AppStore, flows: ScreenFlows) {
    this.store = store;
    this.flows = flows;
  }

  async submit(): Promise<void> {
    const { kind } = this.store.getState().screen;
    if (kind === 'new-recording') await this.flows.recording.submitForm();
    else if (kind === 'library') await this.flows.library.submit();
    else if (kind === 'certificates') await this.flows.certificates.submit();
    else if (kind === 'editor') this.flows.editor.submit();
    else if (kind === 'changes') this.flows.changes.submit();
    else if (kind === 'run-inputs') await this.flows.replay.submitInputs();
  }

  cancel(): Promise<void> | undefined {
    const { kind } = this.store.getState().screen;
    if (kind === 'new-recording') {
      this.store.dispatch({ type: 'navigate', target: 'main-menu' });
    } else if (kind === 'library') {
      this.store.dispatch({ type: 'cancel-mode' });
    } else if (kind === 'certificates') {
      this.flows.certificates.cancel();
    } else if (kind === 'editor') {
      return this.flows.editor.cancel();
    } else if (kind === 'mcp') {
      this.flows.mcp.cancel();
    } else if (kind === 'changes') {
      return this.flows.changes.cancel();
    } else {
      return this.flows.library.show();
    }
    return undefined;
  }

  halt({ kind }: Intent): Promise<void> | undefined {
    return kind === 'cancel' ? this.flows.editor.stopPreview() : undefined;
  }

  async stopRuns(): Promise<void> {
    await this.flows.replay.cancel();
    await this.flows.editor.stopPreview();
  }

  async answerConfirm(isYes: boolean): Promise<void> {
    const { kind } = this.store.getState().screen;
    if (kind === 'recording') await this.answerRecording(isYes);
    else if (kind === 'certificates') {
      await this.flows.certificates.answerDelete(isYes);
    } else if (kind === 'editor') {
      await this.flows.editor.answerDiscard(isYes);
    } else if (kind === 'mcp') await this.flows.mcp.answer(isYes);
    else if (kind === 'changes') await this.flows.changes.answer(isYes);
    else await this.flows.library.answerDelete(isYes);
  }

  private answerRecording(isYes: boolean): Promise<void> {
    const { screen } = this.store.getState();
    const isRestart = screen.kind === 'recording' && screen.isConfirmingRestart;
    return isRestart
      ? this.flows.recording.answerRestart(isYes)
      : this.flows.recording.answerDiscard(isYes);
  }

  respondToDialog(action: 'accept' | 'dismiss'): Promise<void> | undefined {
    const { kind } = this.store.getState().screen;
    if (kind === 'replay') {
      this.flows.replay.respondToDialog(action);
      return undefined;
    }
    if (kind === 'editor') return this.flows.editor.answerDialog(action);
    return this.flows.recording.respondToDialog(action);
  }

  report(message: string): void {
    const { kind } = this.store.getState().screen;
    if (kind === 'new-recording') {
      this.store.dispatch({ type: 'form-error', message });
    } else if (kind === 'library') {
      this.store.dispatch({ type: 'library-error', message });
    } else if (kind === 'certificates') {
      this.store.dispatch({ type: 'certificates-error', message });
    } else if (kind === 'editor') {
      this.flows.editor.change({ kind: 'failed', message });
    } else if (kind === 'mcp') {
      this.store.dispatch({ type: 'mcp-error', message });
    } else if (kind === 'changes') {
      this.store.dispatch({ type: 'changes-error', message });
    }
  }
}
