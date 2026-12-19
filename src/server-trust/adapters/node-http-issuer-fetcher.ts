import http from 'node:http';
import https from 'node:https';
import type { IssuerFetcher } from '../application/ports/issuer-fetcher.ts';
import { isFetchableIssuerUrl, redirectTarget } from '../domain/issuer-url.ts';
import {
  ISSUER_FETCH_TIMEOUT_MS,
  MAX_ISSUER_BYTES,
  MAX_ISSUER_REDIRECTS,
} from '../domain/trust-limits.ts';

export interface IssuerFetcherOptions {
  readonly timeoutMs?: number;
}

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([
  301, 302, 303, 307, 308,
]);

interface Answer {
  readonly status: number;
  readonly location: string | undefined;
  readonly body: Buffer | null;
}

function isOverCap(response: http.IncomingMessage): boolean {
  return Number(response.headers['content-length'] ?? 0) > MAX_ISSUER_BYTES;
}

/** Reads one body, stopping (and closing the connection) at the size cap. */
function readCapped(response: http.IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    response.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_ISSUER_BYTES) {
        response.destroy();
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });
    response.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    response.on('error', reject);
  });
}

function requestOnce(url: string, signal: AbortSignal): Promise<Answer> {
  const transport = url.startsWith('https:') ? https : http;
  return new Promise((resolve, reject) => {
    // agent:false keeps every request on its own connection and cookie-free.
    const request = transport.get(
      url,
      {
        agent: false,
        signal,
        headers: { accept: 'application/pkix-cert, */*' },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = response.headers.location;
        if (status !== 200 || isOverCap(response)) {
          response.destroy();
          resolve({ status, location, body: null });
          return;
        }
        readCapped(response).then((body) => {
          resolve({ status, location, body });
        }, reject);
      },
    );
    request.on('error', reject);
  });
}

async function follow(
  url: string,
  redirects: number,
  signal: AbortSignal,
): Promise<Uint8Array | null> {
  const answer = await requestOnce(url, signal);
  if (REDIRECT_STATUSES.has(answer.status)) {
    const next = redirectTarget(url, answer.location);
    if (next === null || redirects >= MAX_ISSUER_REDIRECTS) return null;
    return follow(next, redirects + 1, signal);
  }
  return answer.status === 200 ? answer.body : null;
}

export function createNodeIssuerFetcher(
  options: IssuerFetcherOptions = {},
): IssuerFetcher {
  const timeoutMs = options.timeoutMs ?? ISSUER_FETCH_TIMEOUT_MS;
  return {
    async fetch(url, signal) {
      if (!isFetchableIssuerUrl(url) || signal.aborted) return null;
      const bounded = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
      try {
        return await follow(url, 0, bounded);
      } catch {
        return null;
      }
    },
  };
}
