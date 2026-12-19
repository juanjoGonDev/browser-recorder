import type {
  ManagedReplayStatus,
  RecorderTools,
} from './ports/recorder-tools.ts';
import type { ToolArguments } from '../domain/tool-arguments.ts';
import { ToolFailure, messageOf, type HandledCall } from './tool-failure.ts';

type ManagedSessionArguments = Extract<
  ToolArguments,
  { readonly sessionId: string }
>;
type StartManagedArguments = Extract<
  ToolArguments,
  { readonly tool: 'start_managed_replay' }
>;

const MANAGED_BUSY_MESSAGE =
  'A managed replay is still active; inspect or cancel that session first.';
const TERMINAL_MANAGED_STATES = new Set<ManagedReplayStatus['status']>([
  'succeeded',
  'failed',
  'cancelled',
]);

function managedCall(status: ManagedReplayStatus): HandledCall {
  return {
    structured: { ...status },
    summary: `${status.recordingSlug}: ${status.status}`,
  };
}

export class ManagedReplayHandlers {
  private readonly tools: RecorderTools;
  private activeManagedSessionId: string | null = null;

  constructor(tools: RecorderTools) {
    this.tools = tools;
  }

  async start(
    slug: string,
    args: StartManagedArguments,
    signal: AbortSignal,
  ): Promise<HandledCall> {
    const status = await this.tools
      .startManagedReplay(slug, {
        maxRepeatBodies: args.maxRepeatBodies,
        minimumIntervalMs: args.minimumIntervalMs,
        inputs: args.inputs,
        signal,
      })
      .catch((error: unknown) => {
        throw new ToolFailure(
          messageOf(error),
          'managed replay could not start',
        );
      });
    if (!TERMINAL_MANAGED_STATES.has(status.status)) {
      this.activeManagedSessionId = status.sessionId;
    }
    return managedCall(status);
  }

  runSession(args: ManagedSessionArguments): Promise<HandledCall> {
    if (args.tool === 'get_managed_replay_status') {
      return this.runStatus(
        () => this.tools.getManagedReplayStatus(args.sessionId),
        'managed replay status failed',
      );
    }
    if (args.tool === 'continue_managed_replay') {
      return this.runStatus(
        () => this.tools.continueManagedReplay(args.sessionId),
        'managed replay continue failed',
      );
    }
    return this.runStatus(
      () => this.tools.cancelManagedReplay(args.sessionId),
      'managed replay cancel failed',
    );
  }

  async ensureNoActiveSession(): Promise<void> {
    const sessionId = this.activeManagedSessionId;
    if (sessionId === null) return;
    const status = await this.tools
      .getManagedReplayStatus(sessionId)
      .catch(() => null);
    if (status !== null && TERMINAL_MANAGED_STATES.has(status.status)) {
      this.activeManagedSessionId = null;
    }
    if (this.activeManagedSessionId !== null) {
      throw new ToolFailure(MANAGED_BUSY_MESSAGE, 'managed replay active');
    }
  }

  private async runStatus(
    run: () => Promise<ManagedReplayStatus>,
    failure: string,
  ): Promise<HandledCall> {
    const status = await run().catch((error: unknown) => {
      throw new ToolFailure(messageOf(error), failure);
    });
    if (
      status.sessionId === this.activeManagedSessionId &&
      TERMINAL_MANAGED_STATES.has(status.status)
    ) {
      this.activeManagedSessionId = null;
    }
    return managedCall(status);
  }
}
