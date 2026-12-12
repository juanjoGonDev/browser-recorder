import type { ReplayTimingChoice } from '../../domain/tool-arguments.ts';

/** One entry of the library; an unreadable recording has no name. */
export interface RecordingListing {
  readonly slug: string;
  readonly name: string | null;
  readonly isReadable: boolean;
  readonly stepCount: number | null;
  readonly createdAt: string | null;
}

/** A step as a result shows it: what it acts on, never what it types. */
export interface StepView {
  readonly index: number;
  readonly kind: string;
  readonly target: string;
}

export interface RecordingDescription {
  readonly slug: string;
  readonly name: string;
  readonly startUrl: string | null;
  readonly stepCount: number;
  readonly steps: readonly StepView[];
  readonly isTruncated: boolean;
}

export type RecordingLookup =
  | { readonly kind: 'found'; readonly slug: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ambiguous'; readonly slugs: readonly string[] };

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
}

export interface ReplayRequest {
  readonly isHeadless: boolean;
  readonly timing: ReplayTimingChoice;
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
  /** Settles after the profile copy of the run was deleted. */
  replay(slug: string, request: ReplayRequest): Promise<RunSummary>;
  /** The newest saved run of the recording, `null` when none can be read. */
  lastRun(slug: string): Promise<RunSummary | null>;
}
