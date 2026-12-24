import {
  bearerOf,
  errorResponse,
  isKnownCaller,
  methodOf,
  parseRunBody,
  routeOf,
  type HttpRequest,
  type HttpResponse,
  type Route,
} from '../domain/http-contract.ts';
import { createRateLimit } from '../domain/rate-limit.ts';
import type { Clock, PublishedRuns, RunReply } from './ports/published-runs.ts';
import { createRunGate, type GateLimits } from './run-gate.ts';

type RunGate = ReturnType<typeof createRunGate>;

export interface RequestLimits extends GateLimits {
  readonly requestsPerMinute: number;
  /** The deadline of one run. */
  readonly runMs: number;
}

export interface RequestHandlerDeps {
  readonly runs: PublishedRuns;
  readonly token: string;
  /** The `host:port` names a client may use. */
  readonly hosts: readonly string[];
  readonly clock: Clock;
  /** A constant-time comparison. */
  readonly isSameSecret: (given: string, expected: string) => boolean;
  readonly limits: RequestLimits;
}

export type RequestHandler = (request: HttpRequest) => Promise<HttpResponse>;

const NOT_FOUND = errorResponse(404, 'Not found.');

function replyResponse(reply: RunReply): HttpResponse {
  switch (reply.kind) {
    case 'done':
      return { status: 200, body: reply.envelope };
    case 'invalid':
      return errorResponse(400, reply.message);
    case 'unknown':
      return NOT_FOUND;
    case 'unavailable':
      return errorResponse(503, 'The run could not start.');
  }
}

function refusal(
  request: HttpRequest,
  route: Route,
  deps: RequestHandlerDeps,
): HttpResponse | null {
  const given = bearerOf(request.authorization);
  if (given === null || !deps.isSameSecret(given, deps.token)) {
    return errorResponse(401, 'A valid bearer token is required.');
  }
  return request.method === methodOf(route)
    ? null
    : errorResponse(405, 'Method not allowed.');
}

async function runScript(
  { deps, gate }: { deps: RequestHandlerDeps; gate: RunGate },
  slug: string,
  request: HttpRequest,
): Promise<HttpResponse> {
  if ((await deps.runs.describe(slug)) === null) return NOT_FOUND;
  const body = await request.readBody();
  if (body === null) return errorResponse(413, 'The body is too large.');
  const input = parseRunBody(body);
  if (input === null) {
    return errorResponse(400, 'The body must be { "input": { ... } }.');
  }
  return gate(async () => {
    const deadline = AbortSignal.timeout(deps.limits.runMs);
    const signal = AbortSignal.any([request.signal, deadline]);
    return replyResponse(await deps.runs.run(slug, input, signal));
  });
}

export function createRequestHandler(deps: RequestHandlerDeps): RequestHandler {
  const { runs, limits } = deps;
  const isWithinRate = createRateLimit(limits.requestsPerMinute);
  const gate = createRunGate(limits);

  async function answer(route: Route, request: HttpRequest) {
    if (route.kind === 'run') {
      return runScript({ deps, gate }, route.slug, request);
    }
    if (route.kind !== 'describe') {
      return { status: 200, body: { scripts: await runs.list() } };
    }
    const script = await runs.describe(route.slug);
    return script === null ? NOT_FOUND : { status: 200, body: script };
  }

  return async (request) => {
    if (!isKnownCaller(request, deps.hosts)) {
      return errorResponse(403, 'Unknown host or origin.');
    }
    const route = routeOf(request.path);
    if (route === null) return NOT_FOUND;
    if (route.kind === 'health') return { status: 200, body: { ok: true } };
    const refused = refusal(request, route, deps);
    if (refused !== null) return refused;
    if (!isWithinRate(deps.clock.now())) {
      return errorResponse(429, 'Too many requests.');
    }
    return answer(route, request);
  };
}
