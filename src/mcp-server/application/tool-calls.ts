import type { ActivityOutcome } from '../domain/activity-entry.ts';
import {
  accessOf,
  denialMessage,
  findClient,
  type Access,
  type McpClient,
} from '../domain/client-permissions.ts';
import {
  RPC_ERRORS,
  toolFailure,
  toolSuccess,
  type RpcError,
  type ToolResult,
} from '../domain/mcp-protocol.ts';
import { parseToolArguments } from '../domain/tool-arguments.ts';
import { findTool } from '../domain/tool-catalog.ts';
import type { ToolDefinition } from '../domain/tool-definition.ts';
import type { ActivityLog, ClientStore } from './ports/mcp-storage.ts';
import { ToolFailure, type HandledCall } from './tool-failure.ts';
import type { ToolHandlers } from './tool-handlers.ts';

/** Who is calling: what the session learned from `initialize`. */
export interface SessionClient {
  readonly key: string;
  readonly name: string;
}

export type CallOutcome =
  | { readonly kind: 'result'; readonly result: ToolResult }
  | { readonly kind: 'error'; readonly error: RpcError };

export interface ToolCallDeps {
  readonly handlers: ToolHandlers;
  readonly clients: Pick<ClientStore, 'read'>;
  readonly activity: Pick<ActivityLog, 'append'>;
  readonly now: () => Date;
}

export interface ToolCalls {
  call(
    client: SessionClient,
    params: unknown,
    signal: AbortSignal,
  ): Promise<CallOutcome>;
}

const MAX_SHOWN_NAME = 60;
const DENIAL_SUMMARIES: Readonly<
  Record<Extract<Access, { kind: 'denied' }>['reason'], string>
> = { pending: 'pending', revoked: 'revoked', 'not-granted': 'not granted' };

function invalidParams(message: string): CallOutcome {
  return {
    kind: 'error',
    error: { code: RPC_ERRORS.invalidParams, message },
  };
}

function result(value: ToolResult): CallOutcome {
  return { kind: 'result', result: value };
}

function fieldsOf(params: unknown): Readonly<Record<string, unknown>> {
  return typeof params === 'object' && params !== null
    ? (params as Readonly<Record<string, unknown>>)
    : {};
}

export function createToolCalls(deps: ToolCallDeps): ToolCalls {
  return new GatedToolCalls(deps);
}

class GatedToolCalls implements ToolCalls {
  private readonly deps: ToolCallDeps;

  constructor(deps: ToolCallDeps) {
    this.deps = deps;
  }

  async call(
    client: SessionClient,
    params: unknown,
    signal: AbortSignal,
  ): Promise<CallOutcome> {
    const fields = fieldsOf(params);
    const { name } = fields;
    if (typeof name !== 'string') {
      return invalidParams('tools/call needs the name of a tool.');
    }
    const tool = findTool(name);
    if (tool === null) {
      return invalidParams(`Unknown tool "${name.slice(0, MAX_SHOWN_NAME)}".`);
    }
    const record = { client, tool: tool.name };
    const outcome = await this.gated(client, tool, {
      raw: fields['arguments'],
      signal,
    });
    await this.log(record, outcome);
    return result(outcome.result);
  }

  private async gated(
    client: SessionClient,
    tool: ToolDefinition,
    call: { readonly raw: unknown; readonly signal: AbortSignal },
  ): Promise<LoggedResult> {
    const access = await this.accessOf(client, tool);
    if (access.kind === 'denied') {
      const message = denialMessage(client.name, access.missing, access.reason);
      return logged(
        'denied',
        DENIAL_SUMMARIES[access.reason],
        toolFailure(message),
      );
    }
    const parsed = parseToolArguments(tool.name, call.raw);
    if (parsed.kind === 'invalid') {
      return logged('error', 'invalid arguments', toolFailure(parsed.message));
    }
    return this.handled(
      () => this.deps.handlers.run(parsed.args, call.signal, client.name),
      tool,
    );
  }

  /** Read at every call: a grant changed in the TUI applies to the next one. */
  private async accessOf(
    client: SessionClient,
    tool: ToolDefinition,
  ): Promise<Access> {
    const clients: readonly McpClient[] = await this.deps.clients
      .read()
      .catch(() => []);
    return accessOf(findClient(clients, client.key), tool.permissions);
  }

  private async handled(
    run: () => Promise<HandledCall>,
    tool: ToolDefinition,
  ): Promise<LoggedResult> {
    try {
      const handled = await run();
      return logged('ok', handled.summary, toolSuccess(handled.structured));
    } catch (error) {
      if (error instanceof ToolFailure) {
        return logged(
          'error',
          error.summary,
          toolFailure(error.message, error.details),
        );
      }
      // An unexpected error may quote a file it failed to parse: say less.
      return logged(
        'error',
        'internal error',
        toolFailure(`browser-recorder could not complete ${tool.name}.`),
      );
    }
  }

  /** The log is a record, not a gate: a failed write never changes the answer. */
  private async log(
    record: { readonly client: SessionClient; readonly tool: string },
    outcome: LoggedResult,
  ): Promise<void> {
    await this.deps.activity
      .append({
        at: this.deps.now().toISOString(),
        client: record.client.name,
        tool: record.tool,
        outcome: outcome.outcome,
        summary: outcome.summary,
      })
      .catch(() => undefined);
  }
}

interface LoggedResult {
  readonly outcome: ActivityOutcome;
  readonly summary: string;
  readonly result: ToolResult;
}

function logged(
  outcome: ActivityOutcome,
  summary: string,
  value: ToolResult,
): LoggedResult {
  return { outcome, summary, result: value };
}
