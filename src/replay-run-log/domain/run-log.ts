import type { ResultRecord } from '../../shared/domain/result-record.ts';
import type { BrowserChoice } from '../../shared/domain/browser-choice.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import type { InputValues } from '../../shared/domain/recording-inputs.ts';

export const RUN_LOG_VERSION = 2;
/** Logs still read: version 1 has no results. */
export const READABLE_RUN_LOG_VERSIONS: readonly number[] = [
  1,
  RUN_LOG_VERSION,
];
export const RUN_FILE_NAME = 'run.json';

export type RunOutcome = 'succeeded' | 'failed' | 'cancelled';
export type RunTiming = 'recorded' | 'human';
/** `skipped`: in a branch a condition did not take, so it never ran. */
export type RunStepStatus =
  'passed' | 'failed' | 'interrupted' | 'not-run' | 'skipped';

export interface RunBlock {
  readonly step: number | null;
  readonly tab: number;
  readonly reason: 'status' | 'signature';
  readonly status: number;
  readonly vendor: string | null;
  readonly supportId: string | null;
  readonly url: string;
}

export interface RunNavigation {
  readonly step: number | null;
  readonly tab: number;
  readonly status: number;
  readonly method: string;
  readonly url: string;
  readonly atMs: number;
}

export interface RunRequest {
  readonly step: number | null;
  readonly tab: number;
  readonly status: number | null;
  readonly failure: string | null;
  readonly resourceType: string;
  readonly method: string;
  readonly url: string;
  readonly atMs: number;
}

export interface RunEvidence {
  readonly tab: number;
  readonly screenshot: string | null;
  readonly html: string | null;
  readonly isHtmlTruncated: boolean;
}

export interface CappedEntries<T> {
  readonly entries: readonly T[];
  readonly droppedCount: number;
}

/** The candidate a pick-first chose, counted from one, and how many were read. */
export interface RunPick {
  readonly position: number;
  readonly scanned: number;
}

/** A step that found nothing: no candidate matched, or a loop ran out. */
export interface RunNotFound {
  readonly step: number;
  readonly reason: 'none-found' | 'exhausted';
}

export interface RunStep {
  readonly index: number;
  readonly kind: string;
  readonly target: string;
  readonly status: RunStepStatus;
  readonly startedAtMs: number | null;
  readonly driftMs: number | null;
  /** The last iteration a repeat reached; absent for any other step. */
  readonly iteration?: number;
  readonly pick?: RunPick;
}

/** What `run.json` holds, schema version 2. No typed value, no raw URL. */
export interface RunLog {
  readonly version: typeof RUN_LOG_VERSION;
  readonly recording: { readonly slug: string; readonly name: string };
  readonly browser: {
    readonly id: BrowserChoice['browserId'];
    readonly profileMode: BrowserChoice['profileMode'];
  };
  readonly timing: RunTiming;
  /** The run's inputs, text masked; absent when it had none. */
  readonly inputs?: InputValues;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly outcome: RunOutcome;
  readonly exitCode: number | null;
  readonly error: {
    readonly step: number | null;
    readonly message: string;
  } | null;
  readonly block: RunBlock | null;
  /** Present only when a pick-first or a repeat found nothing. */
  readonly notFound?: RunNotFound;
  readonly steps: readonly RunStep[];
  /** Present only when the recording declares results. */
  readonly results?: readonly ResultRecord[];
  /** The run did not succeed: the results are those settled by then. */
  readonly isPartial?: boolean;
  readonly warnings: readonly string[];
  readonly navigations: CappedEntries<RunNavigation>;
  readonly requests: CappedEntries<RunRequest>;
  readonly evidence: readonly RunEvidence[];
  readonly stderrTail: readonly string[];
}

export type StepProgressStatus = 'pending' | 'running' | 'done' | 'skipped';

/**
 * Everything a log is built from. Plain data, so the feature never imports
 * the replay feature: composition maps a replay's progress onto it.
 */
export interface RunLogInput {
  readonly recording: Pick<
    Recording,
    'slug' | 'name' | 'browser' | 'events' | 'inputs'
  >;
  readonly timing: RunTiming;
  /** The values the run was given, which must never appear in the log. */
  readonly inputs?: InputValues;
  readonly startedAt: Date;
  readonly durationMs: number;
  readonly outcome: RunOutcome;
  readonly exitCode: number | null;
  readonly errorMessage: string | null;
  readonly errorStepIndex: number | null;
  readonly steps: readonly {
    readonly index: number;
    readonly status: StepProgressStatus;
    readonly elapsedMs: number | null;
    readonly driftMs: number | null;
    readonly iteration?: number | null;
    readonly pick?: RunPick | null;
  }[];
  readonly notFound?: RunNotFound | null;
  readonly results?: readonly ResultRecord[];
  readonly block: RunBlock | null;
  readonly navigations: CappedEntries<RunNavigation>;
  readonly requests: CappedEntries<RunRequest>;
  readonly evidence: readonly RunEvidence[];
  readonly warnings: readonly string[];
  readonly stderrTail: readonly string[];
}
