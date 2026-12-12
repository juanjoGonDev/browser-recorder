import type { RecordingEvent } from '../../../shared/domain/recording-event.ts';
import type {
  InputDeclaration,
  ResolvedInputs,
} from '../../../shared/domain/recording-inputs.ts';
import type { ReplayTiming } from '../../../shared/domain/replay-timing.ts';
import type { DialogAnswer, DialogQuestion } from './dialog-asker.ts';
import type { RecordingChoice } from '../../domain/find-recording.ts';

export type RunStatus = 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface RunStepView {
  readonly index: number;
  /** `skipped`: in a branch a condition did not take. */
  readonly status: 'pending' | 'running' | 'done' | 'skipped';
  readonly elapsedMs: number | null;
  /** The iteration a repeat reached, `null` for any other step. */
  readonly iteration?: number | null;
  /** True while a repeat still runs its body. */
  readonly isLooping?: boolean;
  /** The candidate a pick-first chose, counted from one. */
  readonly pick?: {
    readonly position: number;
    readonly scanned: number;
  } | null;
}

/** What the command needs to know of a replay; composition adapts it. */
export interface RunView {
  readonly status: RunStatus;
  readonly steps: readonly RunStepView[];
  /** Highest step the script reported, `null` before the first. */
  readonly lastStepIndex: number | null;
  readonly errorMessage: string | null;
  /** The step that found nothing and why; `null` for every other ending. */
  readonly notFound?: {
    readonly step: number;
    readonly reason: 'none-found' | 'exhausted';
  } | null;
  /** Non-fatal notes the script printed, shown after the run. */
  readonly warnings: readonly string[];
  readonly stderrTail: readonly string[];
  /** Folder holding this run's log, `null` when none was kept. */
  readonly runDirectory: string | null;
  /** The dialog the script waits for an answer to. */
  readonly pendingDialog?: DialogView | null;
}

export type DialogView = DialogQuestion;

export interface ReplayRun {
  readonly name: string;
  readonly events: readonly RecordingEvent[];
  /** Cautions raised while preparing the browser. */
  readonly warnings: readonly string[];
  subscribe(listener: (view: RunView) => void): () => void;
  cancel(): Promise<void>;
  /** Answers the waiting dialog; a no-op when none waits. */
  answerDialog(answer: DialogAnswer): void;
  readonly finished: Promise<RunView>;
  /** Settles once the profile copy of the run was deleted. */
  readonly released: Promise<void>;
}

export interface StartOptions {
  readonly timing: ReplayTiming;
  readonly isHeadless: boolean;
  /** The run's values; absent for a recording without inputs. */
  readonly inputs?: ResolvedInputs;
  /** Whether the script may ask the person for a missing dialog answer. */
  readonly canAskDialogs?: boolean;
}

/** What `--input-file` held, or why it cannot be used, safe to print. */
export type InputFileContent =
  | {
      readonly kind: 'read';
      readonly values: Readonly<Record<string, unknown>>;
    }
  | { readonly kind: 'invalid'; readonly message: string };

/**
 * Everything the command asks of the application. Implemented only in
 * `src/composition/`; tests use fakes.
 */
export interface ReplayCommandServices {
  listRecordings(): Promise<readonly RecordingChoice[]>;
  /** Rejects with a message that is safe to print. */
  startReplay(slug: string, options: StartOptions): Promise<ReplayRun>;
  /** A monotonic clock in milliseconds. */
  now(): number;
  /** The inputs a recording declares, in order; most declare none. */
  inputsOf(slug: string): Promise<readonly InputDeclaration[]>;
  /** Reads `--input-file`: a path, or `-` for standard input. */
  readInputFile(path: string): Promise<InputFileContent>;
  /** The day relative dates are read on, `yyyy-MM-dd`. */
  today(): string;
}
