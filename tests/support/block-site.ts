import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  AKAMAI_PAGE,
  CLOUDFLARE_PAGE,
  F5_PAGE,
  IMPERVA_PAGE,
  MENTIONS_REJECTED_PAGE,
} from './block-pages.ts';

const LOOPBACK = '127.0.0.1';
const HTML = 'text/html; charset=utf-8';
const SLOW_ANSWER_MS = 1200;

interface Reply {
  readonly status: number;
  readonly body: string;
  readonly type?: string;
  /** Holds the answer back, so a block lands while a step already waits. */
  readonly delayMs?: number;
}

const DOCTYPE = '<!DOCTYPE html>';
const page = (body: string): string =>
  `${DOCTYPE}<html><body>${body}</body></html>`;

/**
 * A page whose observer counts every mutation in `window.name`, which an
 * isolated world can read too, to prove nothing mutates it.
 */
const MUTATION_PAGE = page(`<input id="field" value="x"><script>
let total = 0;
window.name = 'mutations:0';
new MutationObserver((list) => { total += list.length; window.name = 'mutations:' + total; })
  .observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
</script>`);

const ROUTES: Readonly<Partial<Record<string, Reply>>> = {
  '/ok': { status: 200, body: page('<h1>Welcome</h1>') },
  '/f5': { status: 200, body: F5_PAGE },
  '/cloudflare': { status: 200, body: CLOUDFLARE_PAGE },
  '/akamai': { status: 200, body: AKAMAI_PAGE },
  '/imperva': { status: 200, body: IMPERVA_PAGE },
  '/forbidden': { status: 403, body: page('Forbidden') },
  '/forbidden-f5': { status: 403, body: F5_PAGE },
  '/too-many': { status: 429, body: page('Slow down') },
  '/missing': { status: 404, body: page('Not here') },
  '/mentions-rejected': { status: 200, body: MENTIONS_REJECTED_PAGE },
  '/mutations': { status: 200, body: MUTATION_PAGE },
  '/redirect': { status: 302, body: '' },
  '/frame-forbidden': {
    status: 200,
    body: page(
      '<iframe src="/forbidden" title="inner"></iframe><h1>Outer</h1>',
    ),
  },
  '/script-forbidden': {
    status: 200,
    body: page('<script src="/forbidden.js"></script><h1>Scripted</h1>'),
  },
  '/forbidden.js': { status: 403, body: '', type: 'text/javascript' },
  '/broken-asset': {
    status: 200,
    body: page('<script src="/missing.js"></script><h1>Assets</h1>'),
  },
  '/links': {
    status: 200,
    body: page(
      '<a id="to-f5" href="/f5">Go</a><form method="post" action="/f5"><button id="post-f5">Send</button></form>' +
        '<a id="popup" target="_blank" href="/cloudflare">Popup</a>' +
        '<a id="to-slow-f5" href="/slow-f5">Slow</a>',
    ),
  },
  '/slow-f5': { status: 200, body: F5_PAGE, delayMs: SLOW_ANSWER_MS },
  '/binary': { status: 403, body: 'GIF89a', type: 'image/gif' },
};

function reply(response: ServerResponse, route: Reply): void {
  response.writeHead(route.status, {
    'content-type': route.type ?? HTML,
    ...(route.status === 302 ? { location: '/f5' } : {}),
  });
  response.end(route.body);
}

function handle(request: IncomingMessage, response: ServerResponse): void {
  const { pathname } = new URL(request.url ?? '/', 'http://block.invalid');
  const route = ROUTES[pathname];
  if (route === undefined)
    reply(response, { status: 404, body: page('Not found') });
  else if (route.delayMs === undefined) reply(response, route);
  else {
    setTimeout(() => {
      reply(response, route);
    }, route.delayMs);
  }
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, LOOPBACK, () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

export interface BlockSite {
  /** `http://127.0.0.1:<port>`, no trailing slash. */
  readonly baseUrl: string;
  urlFor(route: string): string;
  close(): Promise<void>;
}

/**
 * A loopback site that answers like the sites that block a replay: F5 serves
 * its rejection page with status 200, a POST to it gets the same page, other
 * vendors serve their block pages, and plain 403 and 429 carry no signature.
 */
export async function startBlockSite(): Promise<BlockSite> {
  const server = createServer(handle);
  const port = await listen(server);
  const baseUrl = `http://${LOOPBACK}:${String(port)}`;
  return {
    baseUrl,
    urlFor: (route) => `${baseUrl}${route}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve();
          else reject(error);
        });
        server.closeAllConnections();
      }),
  };
}
