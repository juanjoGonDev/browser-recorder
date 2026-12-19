import { findRecording } from '../cli/domain/find-recording.ts';
import type {
  InspectRequest,
  PageInspection,
} from '../mcp-server/application/ports/page-inspection.ts';
import type {
  ManagedReplayRequest,
  ManagedReplayStatus,
  RecorderTools,
  RecordingCloneSummary,
  RecordingDescription,
  RecordingListing,
  ReplayRequest,
  RunSummary,
} from '../mcp-server/application/ports/recorder-tools.ts';
import {
  viewRecording,
  type RecordingView,
} from '../mcp-server/domain/recording-view.ts';
import type { RunLogService } from '../replay-run-log/application/run-log-service.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { flattenSteps } from '../shared/domain/recording-event.ts';
import type { LaunchedReplay, ReplayLaunchOptions } from './launch-replay.ts';
import type { InspectLaunch } from './inspect-launch.ts';
import {
  createMcpManagedReplayTools,
  type McpManagedReplayTools,
} from './mcp-managed-replay.ts';
import {
  createMcpOneShotReplayTools,
  latestRunSummary,
  type McpOneShotReplayTools,
} from './mcp-one-shot-replay.ts';
import { resolveMcpReplayInputs } from './mcp-replay-inputs.ts';
import type { McpReplayGate } from './mcp-replay-gate.ts';
import { readableError } from './mcp-readable-error.ts';
import { describeRecording } from './mcp-describe.ts';
import { revisionOf } from './mcp-editing.ts';

export { abortableSpawner } from './mcp-one-shot-replay.ts';

export interface McpRecorderToolsDeps {
  readonly library: Pick<LibraryService, 'list' | 'load' | 'clone'>;
  readonly launch: (
    slug: string,
    options: ReplayLaunchOptions,
    signal: AbortSignal,
  ) => Promise<LaunchedReplay>;
  readonly inspect: (
    run: InspectLaunch,
    signal: AbortSignal,
  ) => Promise<LaunchedReplay>;
  readonly runLog: Pick<RunLogService, 'latestRun'> | undefined;
  readonly isHeadlessForced: boolean;
  readonly now: () => Date;
  readonly today: () => string;
}

function listingOf(
  listing: Awaited<ReturnType<LibraryService['list']>>[number],
): RecordingListing {
  if (listing.kind === 'invalid') {
    return {
      slug: listing.slug,
      name: null,
      isReadable: false,
      stepCount: null,
      createdAt: null,
    };
  }
  const { slug, name, stepCount, createdAt } = listing.summary;
  return { slug, name, isReadable: true, stepCount, createdAt };
}

export function createMcpRecorderTools(
  deps: McpRecorderToolsDeps,
): RecorderTools {
  return new LibraryRecorderTools(deps);
}

class LibraryRecorderTools implements RecorderTools {
  private readonly deps: McpRecorderToolsDeps;
  private readonly managed: McpManagedReplayTools;
  private readonly oneShot: McpOneShotReplayTools;

  constructor(deps: McpRecorderToolsDeps) {
    this.deps = deps;
    const gate: McpReplayGate = { isOneShotActive: false };
    const loadRecording = (slug: string): Promise<Recording> =>
      deps.library.load(slug).catch((error: unknown) => {
        throw readableError(slug, error);
      });
    const launch = (
      slug: string,
      options: ReplayLaunchOptions,
      signal: AbortSignal,
    ): Promise<LaunchedReplay> =>
      deps.launch(slug, options, signal).catch((error: unknown) => {
        throw readableError(slug, error);
      });
    this.managed = createMcpManagedReplayTools({
      loadRecording,
      resolveInputs: (recording, supplied) =>
        resolveMcpReplayInputs(recording, supplied, deps.today()),
      launch,
      isHeadlessForced: deps.isHeadlessForced,
      gate,
    });
    this.oneShot = createMcpOneShotReplayTools({
      loadRecording,
      launch,
      inspect: deps.inspect,
      runLog: deps.runLog,
      isHeadlessForced: deps.isHeadlessForced,
      now: deps.now,
      today: deps.today,
      gate,
      assertCanStart: () => {
        this.managed.assertCanStartOneShot();
      },
    });
  }

  async listRecordings(): Promise<readonly RecordingListing[]> {
    return (await this.deps.library.list()).map(listingOf);
  }

  async findRecording(query: string) {
    return findRecording(await this.listRecordings(), query);
  }

  async describeRecording(slug: string): Promise<RecordingDescription> {
    const recording = await this.loadReadable(slug);
    return describeRecording(recording);
  }

  async viewRecording(slug: string): Promise<RecordingView> {
    const recording = await this.loadReadable(slug);
    const result = viewRecording(recording, revisionOf(recording));
    if (result.kind === 'too-large') {
      throw new Error(`The recording "${slug}" is too large to edit over MCP.`);
    }
    return result.view;
  }

  async cloneRecording(
    slug: string,
    name: string,
  ): Promise<RecordingCloneSummary> {
    const clone = await this.deps.library
      .clone(slug, name)
      .catch((error: unknown) => {
        throw readableError(slug, error);
      });
    return {
      slug: clone.slug,
      name: clone.name,
      stepCount: flattenSteps(clone.events).length,
    };
  }

  startManagedReplay(
    slug: string,
    request: ManagedReplayRequest,
  ): Promise<ManagedReplayStatus> {
    return this.managed.startManagedReplay(slug, request);
  }

  getManagedReplayStatus(sessionId: string): Promise<ManagedReplayStatus> {
    return this.managed.getManagedReplayStatus(sessionId);
  }

  continueManagedReplay(sessionId: string): Promise<ManagedReplayStatus> {
    return this.managed.continueManagedReplay(sessionId);
  }

  cancelManagedReplay(sessionId: string): Promise<ManagedReplayStatus> {
    return this.managed.cancelManagedReplay(sessionId);
  }

  dispose(): Promise<void> {
    return this.managed.dispose();
  }

  replay(slug: string, request: ReplayRequest): Promise<RunSummary> {
    return this.oneShot.replay(slug, request);
  }

  inspectPage(slug: string, request: InspectRequest): Promise<PageInspection> {
    return this.oneShot.inspectPage(slug, request);
  }

  lastRun(slug: string): Promise<RunSummary | null> {
    return latestRunSummary(this.deps.runLog, slug);
  }

  private loadReadable(slug: string): Promise<Recording> {
    return this.deps.library.load(slug).catch((error: unknown) => {
      throw readableError(slug, error);
    });
  }
}
