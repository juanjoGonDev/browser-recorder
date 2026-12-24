import type {
  InputDeclaration,
  InputValues,
} from '../../../shared/domain/recording-inputs.ts';
import type { ResultRecord } from '../../../shared/domain/result-record.ts';
import type { ResultType } from '../../../shared/domain/result-step.ts';
import type { RecordingView } from '../../domain/recording-view.ts';
import type { InspectRequest, PageInspection } from './page-inspection.ts';
import type { StepView } from './step-view.ts';
import type { StepPlace } from '../../domain/step-outline.ts';
import type { ReplayTimingChoice } from '../../domain/tool-arguments.ts';
import type { ObjectSchema } from '../../domain/tool-definition.ts';

/** One entry of the library; an unreadable recording has no name. */
export interface RecordingListing {
  readonly slug: string;
  readonly name: string | null;
  readonly isReadable: boolean;
  readonly stepCount: number | null;
  readonly createdAt: string | null;
}

/** A step of a description: where it sits and what it does besides acting. */
export interface DescribedStep extends StepView, Omit<StepPlace, 'index'> {
  /** Its condition, loop limits, pick-first check or bound value source. */
  readonly detail: string | null;
}

export interface RecordingDescription {
  readonly slug: string;
  readonly name: string;
  readonly schemaVersion: 2 | 3 | 4;
  readonly startUrl: string | null;
  /** What `replay_recording` takes; no default or option of a sensitive one. */
  readonly inputs: readonly InputDeclaration[];
  readonly inputSchema: ObjectSchema;
  readonly stepCount: number;
  readonly steps: readonly DescribedStep[];
  readonly isTruncated: boolean;
  readonly results: readonly DescribedResult[];
}

export interface DescribedResult {
  readonly name: string;
  readonly kind: ResultRecord['kind'];
  readonly type: ResultType;
  readonly step: number;
}

export type RecordingLookup =
  | { readonly kind: 'found'; readonly slug: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ambiguous'; readonly slugs: readonly string[] };

/** How the steps of a run ended; `notRun` is every step that did not finish. */
export interface StepCounts {
  readonly total: number;
  readonly done: number;
  readonly skipped: number;
  readonly notRun: number;
}

export interface RecordingCloneSummary {
  readonly slug: string;
  readonly name: string;
  readonly stepCount: number;
}

export type ManagedReplayState =
  'running' | 'paused' | 'succeeded' | 'failed' | 'cancelled';

/** Safe status only: no progress details, page output, or stored values. */
export interface ManagedReplayStatus {
  readonly sessionId: string;
  readonly recordingSlug: string;
  readonly status: ManagedReplayState;
  readonly pausedStep: number | null;
  readonly steps: StepCounts;
}

export interface ManagedReplayRequest {
  readonly maxRepeatBodies: number;
  readonly minimumIntervalMs: number;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
}

/** A finished run, every text already redacted like the run log. */
export interface RunSummary {
  /** The run folder's name; `null` when the run kept no folder. */
  readonly runId: string | null;
  readonly slug: string;
  readonly name: string;
  readonly outcome: 'succeeded' | 'failed' | 'cancelled';
  readonly startedAt: string;
  readonly durationMs: number;
  readonly warnings: readonly string[];
  /** The first line of the failure, `null` when there was none. */
  readonly errorMessage: string | null;
  readonly failedStep: StepView | null;
  /** The run log saw the site refuse the browser (a WAF block). */
  readonly isBlocked: boolean;
  readonly runFolder: string | null;
  /** The inputs the run used; text is masked like the run log. */
  readonly inputs: InputValues;
  readonly steps: StepCounts;
  /** The numbers of the skipped steps, at most 500. */
  readonly skippedSteps: readonly number[];
  /** Nothing matched a pick-first, or a repeat ran out. */
  readonly notFound: 'none-found' | 'exhausted' | null;
  readonly results?: readonly ResultRecord[];
}

export interface ReplayRequest {
  readonly isHeadless: boolean;
  readonly timing: ReplayTimingChoice;
  /** As the client sent them; the resolver checks them before any browser. */
  readonly inputs: Readonly<Record<string, unknown>>;
  /** Aborting it cancels the replay; the promise still settles once released. */
  readonly signal: AbortSignal;
}

/**
 * What the tools ask of the application. Implemented only in
 * `src/composition/`. Every rejection carries a message that is safe to send
 * to the client: no typed value and no recording content.
 */
export interface RecorderTools {
  listRecordings(): Promise<readonly RecordingListing[]>;
  /** Matches a slug exactly, else a name ignoring case, like the CLI. */
  findRecording(query: string): Promise<RecordingLookup>;
  describeRecording(slug: string): Promise<RecordingDescription>;
  /**
   * The recording as the Edit permission shows it, masked. Rejects, with a
   * message safe for the client, when it cannot be read or is too large.
   */
  viewRecording(slug: string): Promise<RecordingView>;
  /** Settles after the profile copy of the run was deleted. */
  replay(slug: string, request: ReplayRequest): Promise<RunSummary>;
  /**
   * Runs the recording headless up to, not including, a step and reads the
   * page there. Settles after the profile copy was deleted and the temporary
   * script removed; leaves no run folder.
   */
  inspectPage(slug: string, request: InspectRequest): Promise<PageInspection>;
  /** The newest saved run of the recording, `null` when none can be read. */
  lastRun(slug: string): Promise<RunSummary | null>;
  cloneRecording(slug: string, name: string): Promise<RecordingCloneSummary>;
  startManagedReplay(
    slug: string,
    request: ManagedReplayRequest,
  ): Promise<ManagedReplayStatus>;
  getManagedReplayStatus(sessionId: string): Promise<ManagedReplayStatus>;
  continueManagedReplay(sessionId: string): Promise<ManagedReplayStatus>;
  cancelManagedReplay(sessionId: string): Promise<ManagedReplayStatus>;
  /** Cancels managed sessions and waits until their profile copies are released. */
  dispose(): Promise<void>;
}
