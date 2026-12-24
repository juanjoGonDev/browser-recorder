import { createHash, timingSafeEqual } from 'node:crypto';
import {
  createServer,
  type Server,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';

import type { HttpRequest, HttpResponse } from '../domain/http-contract.ts';

const MAX_RESPONSE_BYTES = 262_144;
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 20_000;

export interface ServerOptions {
  readonly host: string;
  readonly port: number;
  readonly maxBodyBytes: number;
}

export interface RunningServer {
  readonly port: number;
  /** Aborts what runs, waits for it to settle and stops listening. */
  close(): Promise<void>;
}

export function isSameSecret(given: string, expected: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** `null` once the body passes the cap. */
async function readBody(
  incoming: IncomingMessage,
  maxBytes: number,
): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= maxBytes) chunks.push(chunk);
  }
  return size > maxBytes ? null : Buffer.concat(chunks).toString('utf8');
}

function send(outgoing: ServerResponse, { status, body }: HttpResponse): void {
  let text = JSON.stringify(body);
  let code = status;
  if (Buffer.byteLength(text) > MAX_RESPONSE_BYTES) {
    text = '{"error":"The response is too large."}';
    code = 503;
  }
  outgoing.writeHead(code, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
  outgoing.end(text);
}

type Handler = (request: HttpRequest) => Promise<HttpResponse>;

async function respond(
  incoming: IncomingMessage,
  outgoing: ServerResponse,
  context: {
    readonly handler: Handler;
    readonly maxBodyBytes: number;
    readonly signal: AbortSignal;
  },
): Promise<void> {
  const body = await readBody(incoming, context.maxBodyBytes);
  if (body === null) {
    send(outgoing, { status: 413, body: { error: 'The body is too large.' } });
    return;
  }
  const { host, origin, authorization } = incoming.headers;
  const [path = ''] = (incoming.url ?? '').split('?');
  const method = incoming.method ?? '';
  const { signal } = context;
  const request = { method, path, host, origin, authorization, body, signal };
  send(outgoing, await context.handler(request));
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
}

export async function startHttpServer(
  handler: Handler,
  { host, port, maxBodyBytes }: ServerOptions,
): Promise<RunningServer> {
  const stopping = new AbortController();
  const running = new Set<Promise<void>>();
  const server = createServer((incoming, outgoing) => {
    const gone = new AbortController();
    outgoing.on('close', () => {
      if (!outgoing.writableFinished) gone.abort();
    });
    const signal = AbortSignal.any([stopping.signal, gone.signal]);
    const work = respond(incoming, outgoing, {
      handler,
      maxBodyBytes,
      signal,
    }).catch(() => {
      if (!outgoing.headersSent) {
        send(outgoing, { status: 500, body: { error: 'Internal error.' } });
      }
    });
    running.add(work);
    void work.finally(() => running.delete(work));
  });
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  await listen(server, port, host);
  const address = server.address();
  return {
    port: typeof address === 'object' && address !== null ? address.port : port,
    close: async () => {
      const closed = new Promise((resolve) => server.close(resolve));
      stopping.abort();
      await Promise.all(running);
      server.closeAllConnections();
      await closed;
    },
  };
}
