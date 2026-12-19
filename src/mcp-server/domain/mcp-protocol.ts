/**
 * The slice of JSON-RPC 2.0 and of the Model Context Protocol this server
 * speaks: one message per line, no batches, results with structured content.
 */

export type JsonRpcId = string | number;

export const RPC_ERRORS = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

export interface RpcError {
  readonly code: number;
  readonly message: string;
}

export type IncomingMessage =
  | {
      readonly kind: 'request';
      readonly id: JsonRpcId;
      readonly method: string;
      readonly params: unknown;
    }
  | {
      readonly kind: 'notification';
      readonly method: string;
      readonly params: unknown;
    }
  /** A blank line, or a response to a request this server never sends. */
  | { readonly kind: 'ignored' }
  | {
      readonly kind: 'invalid';
      readonly id: JsonRpcId | null;
      readonly error: RpcError;
    };

/** A line this long is refused before it is parsed: no message needs it. */
export const MAX_LINE_LENGTH = 1024 * 1024;

const JSON_RPC_VERSION = '2.0';
const PARSE_ERROR: RpcError = {
  code: RPC_ERRORS.parse,
  message: 'Parse error.',
};
const INVALID_REQUEST: RpcError = {
  code: RPC_ERRORS.invalidRequest,
  message: 'Invalid request.',
};
const NO_BATCHES: RpcError = {
  code: RPC_ERRORS.invalidRequest,
  message: 'Batches are not supported.',
};

function invalid(id: JsonRpcId | null, error: RpcError): IncomingMessage {
  return { kind: 'invalid', id, error };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is JsonRpcId {
  return typeof value === 'string' || typeof value === 'number';
}

function parseJson(line: string): { readonly value: unknown } | null {
  try {
    return { value: JSON.parse(line) as unknown };
  } catch {
    return null;
  }
}

function readMessage(
  message: Readonly<Record<string, unknown>>,
): IncomingMessage {
  const hasId = Object.hasOwn(message, 'id');
  const id = isId(message['id']) ? message['id'] : null;
  if (message['jsonrpc'] !== JSON_RPC_VERSION)
    return invalid(id, INVALID_REQUEST);
  const { method, params } = message;
  if (!Object.hasOwn(message, 'method')) {
    return hasId ? { kind: 'ignored' } : invalid(null, INVALID_REQUEST);
  }
  if (typeof method !== 'string') return invalid(id, INVALID_REQUEST);
  if (!hasId) return { kind: 'notification', method, params };
  if (id === null) return invalid(null, INVALID_REQUEST);
  return { kind: 'request', id, method, params };
}

/** One line from the client, read into the message it holds. Never throws. */
export function parseMessage(line: string): IncomingMessage {
  if (line.trim() === '') return { kind: 'ignored' };
  if (line.length > MAX_LINE_LENGTH) return invalid(null, PARSE_ERROR);
  const parsed = parseJson(line);
  if (parsed === null) return invalid(null, PARSE_ERROR);
  if (Array.isArray(parsed.value)) return invalid(null, NO_BATCHES);
  if (!isRecord(parsed.value)) return invalid(null, INVALID_REQUEST);
  return readMessage(parsed.value);
}

/** `JSON.stringify` escapes line breaks inside strings: one message, one line. */
export function serializeResult(id: JsonRpcId, result: object): string {
  return JSON.stringify({ jsonrpc: JSON_RPC_VERSION, id, result });
}

export function serializeError(id: JsonRpcId | null, error: RpcError): string {
  return JSON.stringify({ jsonrpc: JSON_RPC_VERSION, id, error });
}

/** What a client asking for a version this server does not know is offered. */
export const LATEST_PROTOCOL_VERSION = '2025-11-25';

const SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = [
  LATEST_PROTOCOL_VERSION,
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
];

/** The client's version when this server speaks it, else the latest. */
export function negotiateVersion(requested: unknown): string {
  return typeof requested === 'string' &&
    SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
    ? requested
    : LATEST_PROTOCOL_VERSION;
}

export interface ClientInfo {
  readonly name: string;
  readonly version: string | null;
}

/** What `initialize` says about the client; an empty name when it says nothing. */
export function readClientInfo(params: unknown): ClientInfo {
  const info = isRecord(params) ? params['clientInfo'] : undefined;
  if (!isRecord(info) || typeof info['name'] !== 'string') {
    return { name: '', version: null };
  }
  const { version } = info;
  return {
    name: info['name'],
    version: typeof version === 'string' ? version : null,
  };
}

const SERVER_NAME = 'browser-recorder';

export interface InitializeResult {
  readonly protocolVersion: string;
  readonly capabilities: {
    readonly tools: Readonly<Record<'listChanged', false>>;
  };
  readonly serverInfo: { readonly name: string; readonly version: string };
  readonly instructions: string;
}

export function initializeResult(options: {
  readonly version: string;
  readonly serverVersion: string;
  readonly instructions: string;
}): InitializeResult {
  return {
    protocolVersion: options.version,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: SERVER_NAME, version: options.serverVersion },
    instructions: options.instructions,
  };
}

export interface ToolResult {
  readonly content: readonly { readonly type: 'text'; readonly text: string }[];
  readonly structuredContent?: Readonly<Record<string, unknown>>;
  readonly isError: boolean;
}

/** Clients that predate structured content read the same JSON as text. */
export function toolSuccess(
  structured: Readonly<Record<string, unknown>>,
): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(structured) }],
    structuredContent: structured,
    isError: false,
  };
}

/**
 * A failure the model can read and act on; not a protocol error. `details`
 * lets it fix and retry: they come with the message, as JSON, in both places.
 */
export function toolFailure(
  message: string,
  details?: Readonly<Record<string, unknown>>,
): ToolResult {
  if (details === undefined) {
    return { content: [{ type: 'text', text: message }], isError: true };
  }
  const structured = { message, ...details };
  return {
    content: [{ type: 'text', text: JSON.stringify(structured) }],
    structuredContent: structured,
    isError: true,
  };
}
