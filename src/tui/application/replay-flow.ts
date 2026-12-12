import type { Recording } from '../../shared/domain/recording.ts';
import type { ResolvedInputs } from '../../shared/domain/recording-inputs.ts';
import { resolveInputs } from '../../shared/domain/resolve-inputs.ts';
import type { ReplayTiming } from '../../shared/domain/replay-timing.ts';
import type { LiveReplayView, ReplayView } from '../domain/app-views.ts';
import {
  messageOf,
  syncClock,
  type ControllerDeps,
} from './controller-deps.ts';

export interface ReplayFlow {
  /** Replays at once, or asks for the inputs the recording declares first. */
  start(slug: string, timing: ReplayTiming): Promise<void>;
  /** Enter on the prompt: replays with the values, or names the bad one. */
  submitInputs(): Promise<void>;
  /** Asks the running script to stop; a no-op when nothing is running. */
  cancel(): Promise<void>;
  /** Sends the typed answer of the waiting dialog; a no-op when none waits. */
  respondToDialog(action: 'accept' | 'dismiss'): void;
}

const STARTING_VIEW: ReplayView = {
  status: 'running',
  steps: [],
  errorMessage: null,
  warnings: [],
  runDirectory: null,
  pendingDialog: null,
};

interface Run {
  readonly slug: string;
  readonly recording: Recording;
  readonly timing: ReplayTiming;
  readonly inputs?: ResolvedInputs;
}

export function createReplayFlow(deps: ControllerDeps): ReplayFlow {
  return new LiveReplayFlow(deps);
}

class LiveReplayFlow implements ReplayFlow {
  private live: LiveReplayView | null = null;

  private readonly deps: ControllerDeps;

  constructor(deps: ControllerDeps) {
    this.deps = deps;
  }

  async start(slug: string, timing: ReplayTiming): Promise<void> {
    const { store, services } = this.deps;
    try {
      const recording = await services.library.load(slug);
      const inputs = recording.inputs ?? [];
      if (inputs.length === 0) {
        await this.launch({ slug, recording, timing });
        return;
      }
      store.dispatch({
        type: 'run-inputs-opened',
        name: recording.name,
        slug,
        timing,
        today: services.replay.today(),
        inputs,
      });
    } catch (error) {
      this.fail(error);
    }
  }

  async submitInputs(): Promise<void> {
    const { store, services } = this.deps;
    const { screen } = store.getState();
    if (screen.kind !== 'run-inputs') return;
    const supplied = Object.fromEntries(
      Object.entries(screen.form.values).filter(([, text]) => text !== ''),
    );
    const resolution = resolveInputs(screen.inputs, supplied, screen.today);
    if (resolution.kind === 'invalid') {
      const [issue] = resolution.issues;
      store.dispatch({
        type: 'run-inputs-invalid',
        name: issue?.name ?? null,
        message: issue?.message ?? 'The inputs are not valid.',
      });
      return;
    }
    store.dispatch({ type: 'run-inputs-remembered' });
    try {
      const recording = await services.library.load(screen.slug);
      const inputs = { values: resolution.values, today: screen.today };
      await this.launch({
        slug: screen.slug,
        recording,
        timing: screen.timing,
        inputs,
      });
    } catch (error) {
      this.fail(error);
    }
  }

  /** Starts the script; a failure is for the caller's catch to show. */
  private async launch(run: Run): Promise<void> {
    const { store, services } = this.deps;
    const { slug, recording, timing, inputs } = run;
    const live = await services.replay.start(slug, timing, inputs);
    syncClock(this.deps);
    store.dispatch({
      type: 'replay-started',
      recording,
      view: STARTING_VIEW,
      warnings: live.warnings,
      timing,
    });
    this.live = live;
    live.subscribe((view) => {
      store.dispatch({ type: 'replay-updated', view });
    });
    void this.watchFinish(live);
  }

  /** The prompt shows its own failure; any other screen reports to the Library. */
  private fail(error: unknown): void {
    const { store } = this.deps;
    const message = messageOf(error);
    if (store.getState().screen.kind === 'run-inputs') {
      store.dispatch({ type: 'run-inputs-invalid', name: null, message });
    } else store.dispatch({ type: 'library-error', message });
  }

  async cancel(): Promise<void> {
    await this.live?.cancel();
  }

  respondToDialog(action: 'accept' | 'dismiss'): void {
    const { screen } = this.deps.store.getState();
    if (this.live === null || screen.kind !== 'replay') return;
    const dialog = screen.view.pendingDialog ?? null;
    if (dialog === null) return;
    const isPromptAnswer =
      action === 'accept' && dialog.dialogType === 'prompt';
    this.live.answerDialog({
      action,
      promptText: isPromptAnswer ? (screen.promptText?.value ?? '') : null,
    });
  }

  private async watchFinish(live: LiveReplayView): Promise<void> {
    const { store } = this.deps;
    try {
      store.dispatch({ type: 'replay-updated', view: await live.finished });
    } catch (error) {
      store.dispatch({
        type: 'replay-updated',
        view: {
          ...STARTING_VIEW,
          status: 'failed',
          errorMessage: messageOf(error),
        },
      });
    }
    if (this.live === live) this.live = null;
  }
}
