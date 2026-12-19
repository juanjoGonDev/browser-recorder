import {
  clientKeyOf,
  clientNameOf,
  identifyClient,
} from '../domain/client-permissions.ts';
import {
  RPC_ERRORS,
  initializeResult,
  negotiateVersion,
  parseMessage,
  readClientInfo,
  serializeError,
  serializeResult,
  type IncomingMessage,
  type JsonRpcId,
} from '../domain/mcp-protocol.ts';
import { listedTools } from '../domain/tool-catalog.ts';
import type { ClientStore } from './ports/mcp-storage.ts';
import type { SessionClient, ToolCalls } from './tool-calls.ts';

export interface McpSessionDeps {
  /** This package's version, for `serverInfo`. */
  readonly serverVersion: string;
  readonly clients: Pick<ClientStore, 'update'>;
  readonly tools: ToolCalls;
  readonly now: () => Date;
}

/** One client connection: its lifecycle and the calls it has running. */
export interface McpSession {
  /** The reply to one line, or `null` when it needs none. Never rejects. */
  handle(line: string): Promise<string | null>;
  /** Aborts every running call; each still answers, a replay as cancelled. */
  close(): void;
}

type Request = Extract<IncomingMessage, { kind: 'request' }>;

const INSTRUCTIONS =
  'browser-recorder replays browser sessions the user recorded. Each tool needs a permission the user grants to this client in browser-recorder: run `browser-recorder` in a terminal and open "MCP". A denied call says which permission is missing. Refer to a recording by the name or the slug list_recordings shows. Before reasoning about a change to a recording, call get_editing_guide. Without the Edit permission, results never contain typed values, passwords or URL queries; get_recording (Edit) shows typed text but never passwords, sensitive inputs or URL queries.';
const NOT_INITIALIZED = 'Send initialize first.';
const ALREADY_INITIALIZED = 'The session is already initialized.';
const ID_IN_USE =
  'A request with this id is still running: use a new id for each request.';

function isId(value: unknown): value is JsonRpcId {
  return typeof value === 'string' || typeof value === 'number';
}

function requestIdOf(params: unknown): JsonRpcId | null {
  if (typeof params !== 'object' || params === null) return null;
  const { requestId } = params as { readonly requestId?: unknown };
  return isId(requestId) ? requestId : null;
}

export function createMcpSession(deps: McpSessionDeps): McpSession {
  return new ClientSession(deps);
}

class ClientSession implements McpSession {
  private readonly deps: McpSessionDeps;
  private client: SessionClient | null = null;
  private readonly running = new Map<JsonRpcId, AbortController>();
  /** Calls the client cancelled: the spec says they get no answer. */
  private readonly dropped = new Set<JsonRpcId>();

  constructor(deps: McpSessionDeps) {
    this.deps = deps;
  }

  async handle(line: string): Promise<string | null> {
    const message = parseMessage(line);
    switch (message.kind) {
      case 'ignored':
        return null;
      case 'invalid':
        return serializeError(message.id, message.error);
      case 'notification':
        this.notify(message.method, message.params);
        return null;
      case 'request':
        return this.request(message);
    }
  }

  close(): void {
    for (const controller of this.running.values()) controller.abort();
  }

  private notify(method: string, params: unknown): void {
    if (method !== 'notifications/cancelled') return;
    const id = requestIdOf(params);
    const controller = id === null ? undefined : this.running.get(id);
    if (id === null || controller === undefined) return;
    this.dropped.add(id);
    controller.abort();
  }

  private async request(message: Request): Promise<string | null> {
    const { id, method, params } = message;
    if (method === 'ping') return serializeResult(id, {});
    if (method === 'initialize') return this.initialize(id, params);
    const { client } = this;
    if (client === null) return this.refuse(id, NOT_INITIALIZED);
    if (method === 'tools/list') {
      return serializeResult(id, { tools: listedTools() });
    }
    if (method === 'tools/call') {
      // A second controller under one id would leave the first call beyond
      // the reach of cancel and close.
      if (this.running.has(id)) return this.refuse(id, ID_IN_USE);
      return this.call(client, message);
    }
    return serializeError(id, {
      code: RPC_ERRORS.methodNotFound,
      message: 'Method not found.',
    });
  }

  private refuse(id: JsonRpcId, message: string): string {
    return serializeError(id, { code: RPC_ERRORS.invalidRequest, message });
  }

  /** The client is set before the store is written, so a pipelined request after it is served. */
  private async initialize(id: JsonRpcId, params: unknown): Promise<string> {
    if (this.client !== null) return this.refuse(id, ALREADY_INITIALIZED);
    const info = readClientInfo(params);
    this.client = {
      key: clientKeyOf(info.name),
      name: clientNameOf(info.name),
    };
    const nowIso = this.deps.now().toISOString();
    // A client that cannot be stored stays unknown, which is denied anyway.
    await this.deps.clients
      .update((clients) => identifyClient(clients, info.name, nowIso))
      .catch(() => undefined);
    const version = negotiateVersion(
      (params as { readonly protocolVersion?: unknown } | undefined)
        ?.protocolVersion,
    );
    return serializeResult(
      id,
      initializeResult({
        version,
        serverVersion: this.deps.serverVersion,
        instructions: INSTRUCTIONS,
      }),
    );
  }

  private async call(
    client: SessionClient,
    message: Request,
  ): Promise<string | null> {
    const { id } = message;
    const controller = new AbortController();
    this.running.set(id, controller);
    try {
      const outcome = await this.deps.tools.call(
        client,
        message.params,
        controller.signal,
      );
      if (this.dropped.has(id)) return null;
      return outcome.kind === 'result'
        ? serializeResult(id, outcome.result)
        : serializeError(id, outcome.error);
    } finally {
      // The id is free again: a later call under it starts afresh.
      this.running.delete(id);
      this.dropped.delete(id);
    }
  }
}
