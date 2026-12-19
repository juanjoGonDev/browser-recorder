import { randomUUID } from 'node:crypto';

import type {
  ManagedReplayRequest,
  ManagedReplayState,
  ManagedReplayStatus,
  RecorderTools,
} from '../mcp-server/application/ports/recorder-tools.ts';
import { managedRepeatProblem } from '../mcp-server/domain/managed-repeat-policy.ts';
import type { LiveReplay } from '../replay/application/replay-runner.ts';
import type { ReplayProgress } from '../replay/domain/replay-progress.ts';
import type { Recording } from '../shared/domain/recording.ts';
import type { ResolvedInputs } from '../shared/domain/recording-inputs.ts';
import { flattenSteps } from '../shared/domain/recording-event.ts';
import { humanTiming } from '../shared/domain/replay-timing.ts';
import type { LaunchedReplay, ReplayLaunchOptions } from './launch-replay.ts';
import type { McpReplayGate } from './mcp-replay-gate.ts';

const MAX_CACHED_MANAGED_SESSIONS = 50;
const MANAGED_BUSY =
  'Another replay is already running in this server process; wait for it to finish.';
const MANAGED_REPEAT_MESSAGES = {
  'no-repeat': 'Managed replay requires at least one guarded repeat.',
  'unguarded-repeat': 'Every managed repeat requires a retryWhen guard.',
  'continue-on-exhaustion':
    'Every managed repeat must fail when its iteration limit is reached.',
} as const;

interface ActiveManagedSession {
  readonly sessionId: string;
  readonly recordingSlug: string;
  readonly stepCount: number;
  readonly live: LiveReplay;
  readonly released: Promise<void>;
  cancelPromise: Promise<void> | null;
}

export interface McpManagedReplayDeps {
  readonly loadRecording: (slug: string) => Promise<Recording>;
  readonly resolveInputs: (
    recording: Recording,
    supplied: Readonly<Record<string, unknown>>,
  ) => ResolvedInputs | null;
  readonly launch: (
    slug: string,
    options: ReplayLaunchOptions,
    signal: AbortSignal,
  ) => Promise<LaunchedReplay>;
  readonly isHeadlessForced: boolean;
  readonly gate: McpReplayGate;
}

export type McpManagedReplayTools = Pick<
  RecorderTools,
  | 'startManagedReplay'
  | 'getManagedReplayStatus'
  | 'continueManagedReplay'
  | 'cancelManagedReplay'
  | 'dispose'
> & { assertCanStartOneShot(): void };

function managedStatusOf(
  session: Pick<
    ActiveManagedSession,
    'sessionId' | 'recordingSlug' | 'stepCount'
  >,
  progress: ReplayProgress,
): ManagedReplayStatus {
  const done = progress.steps.filter((step) => step.status === 'done').length;
  const skipped = progress.steps.filter(
    (step) => step.status === 'skipped',
  ).length;
  const status: ManagedReplayState =
    progress.status === 'running' && progress.pausedStep != null
      ? 'paused'
      : progress.status;
  return {
    sessionId: session.sessionId,
    recordingSlug: session.recordingSlug,
    status,
    pausedStep: progress.pausedStep ?? null,
    steps: {
      total: session.stepCount,
      done,
      skipped,
      notRun: Math.max(0, session.stepCount - done - skipped),
    },
  };
}

function isCancelled(isDisposed: boolean, signal: AbortSignal): boolean {
  return isDisposed || signal.aborted;
}

export function createMcpManagedReplayTools(
  deps: McpManagedReplayDeps,
): McpManagedReplayTools {
  return new ManagedReplayTools(deps);
}

class ManagedReplayTools implements McpManagedReplayTools {
  private readonly deps: McpManagedReplayDeps;
  private activeManagedSession: ActiveManagedSession | null = null;
  private readonly managedStatuses = new Map<string, ManagedReplayStatus>();
  private isManagedStarting = false;
  private isDisposed = false;
  private pendingManagedStart: Promise<void> | null = null;
  private disposePromise: Promise<void> | null = null;

  constructor(deps: McpManagedReplayDeps) {
    this.deps = deps;
  }

  async startManagedReplay(
    slug: string,
    request: ManagedReplayRequest,
  ): Promise<ManagedReplayStatus> {
    this.assertCanStartManaged();
    const finishStart = this.beginManagedStart();
    try {
      return await this.runManagedReplay(slug, request);
    } finally {
      finishStart();
    }
  }

  private async runManagedReplay(
    slug: string,
    request: ManagedReplayRequest,
  ): Promise<ManagedReplayStatus> {
    if (request.signal.aborted)
      throw new Error('The call was cancelled before the replay started.');
    const recording = await this.deps.loadRecording(slug);
    const problem = managedRepeatProblem(recording.events);
    if (problem !== null) throw new Error(MANAGED_REPEAT_MESSAGES[problem]);
    const inputs = this.deps.resolveInputs(recording, request.inputs);
    const launched = await this.launchManaged(slug, request, inputs);
    if (isCancelled(this.isDisposed, request.signal)) {
      await this.cancelSession(launched.live);
      await launched.released;
      throw new Error('The call was cancelled before the replay started.');
    }
    return this.trackManagedSession(slug, recording, launched);
  }

  private launchManaged(
    slug: string,
    request: ManagedReplayRequest,
    inputs: ResolvedInputs | null,
  ): Promise<LaunchedReplay> {
    const timing = humanTiming();
    return this.deps.launch(
      slug,
      {
        timing,
        isHeadless: this.deps.isHeadlessForced,
        ...(inputs === null ? {} : { inputs }),
        managedRepeat: {
          maxRepeatBodies: request.maxRepeatBodies,
          minimumRepeatIntervalMs: request.minimumIntervalMs,
        },
      },
      request.signal,
    );
  }

  private trackManagedSession(
    slug: string,
    recording: Recording,
    launched: LaunchedReplay,
  ): ManagedReplayStatus {
    const session: ActiveManagedSession = {
      sessionId: randomUUID(),
      recordingSlug: slug,
      stepCount: flattenSteps(recording.events).length,
      live: launched.live,
      released: launched.released,
      cancelPromise: null,
    };
    this.activeManagedSession = session;
    const status = managedStatusOf(session, session.live.snapshot());
    this.rememberManagedStatus(status);
    void session.live.finished.then(() => this.finishManagedSession(session));
    return status;
  }

  private async finishManagedSession(
    session: ActiveManagedSession,
  ): Promise<void> {
    this.rememberManagedStatus(
      managedStatusOf(session, session.live.snapshot()),
    );
    await session.released;
    if (this.activeManagedSession === session) this.activeManagedSession = null;
  }

  private rememberManagedStatus(status: ManagedReplayStatus): void {
    this.managedStatuses.set(status.sessionId, status);
    if (this.managedStatuses.size <= MAX_CACHED_MANAGED_SESSIONS) return;
    const oldest = this.managedStatuses.keys().next().value;
    if (oldest !== undefined) this.managedStatuses.delete(oldest);
  }

  private assertCanStartManaged(): void {
    if (this.isDisposed) throw new Error('The MCP server is shutting down.');
    if (
      this.deps.gate.isOneShotActive ||
      this.isManagedStarting ||
      this.activeManagedSession !== null
    ) {
      throw new Error(MANAGED_BUSY);
    }
  }

  private beginManagedStart(): () => void {
    let resolve: () => void = () => undefined;
    const pending = new Promise<void>((complete) => {
      resolve = complete;
    });
    this.pendingManagedStart = pending;
    this.isManagedStarting = true;
    return () => {
      this.isManagedStarting = false;
      if (this.pendingManagedStart === pending) this.pendingManagedStart = null;
      resolve();
    };
  }

  getManagedReplayStatus(sessionId: string): Promise<ManagedReplayStatus> {
    const active = this.activeManagedSession;
    if (active?.sessionId === sessionId) {
      const status = managedStatusOf(active, active.live.snapshot());
      this.rememberManagedStatus(status);
      return Promise.resolve(status);
    }
    const status = this.managedStatuses.get(sessionId);
    return status === undefined
      ? Promise.reject(new Error('Managed replay session not found.'))
      : Promise.resolve(status);
  }

  continueManagedReplay(sessionId: string): Promise<ManagedReplayStatus> {
    if (this.isDisposed) throw new Error('The MCP server is shutting down.');
    const session = this.requireActiveManagedSession(sessionId);
    const current = managedStatusOf(session, session.live.snapshot());
    if (current.status !== 'paused') {
      throw new Error('The managed replay is not paused for review.');
    }
    session.live.resume();
    return this.getManagedReplayStatus(sessionId);
  }

  async cancelManagedReplay(sessionId: string): Promise<ManagedReplayStatus> {
    const session = this.requireActiveManagedSession(sessionId);
    await this.cancelSession(session.live);
    await session.released;
    await this.finishManagedSession(session);
    return this.getManagedReplayStatus(sessionId);
  }

  assertCanStartOneShot(): void {
    if (this.isDisposed) throw new Error('The MCP server is shutting down.');
    if (this.isManagedStarting || this.activeManagedSession !== null) {
      throw new Error(MANAGED_BUSY);
    }
  }

  isBusy(): boolean {
    return (
      this.deps.gate.isOneShotActive ||
      this.isManagedStarting ||
      this.activeManagedSession !== null
    );
  }

  dispose(): Promise<void> {
    if (this.disposePromise !== null) return this.disposePromise;
    this.isDisposed = true;
    this.disposePromise = this.releaseActiveManagedSession();
    return this.disposePromise;
  }

  private async releaseActiveManagedSession(): Promise<void> {
    await this.pendingManagedStart;
    const session = this.activeManagedSession;
    if (session === null) return;
    await this.cancelSession(session.live);
    await session.released;
    await this.finishManagedSession(session);
  }

  private cancelSession(live: LiveReplay): Promise<void> {
    const session = this.activeManagedSession;
    if (session === null || session.live !== live) return live.cancel();
    session.cancelPromise ??= live.cancel();
    return session.cancelPromise;
  }

  private requireActiveManagedSession(sessionId: string): ActiveManagedSession {
    const session = this.activeManagedSession;
    if (session?.sessionId !== sessionId) {
      throw new Error('No active managed replay matches this session id.');
    }
    return session;
  }
}
