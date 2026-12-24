export interface HttpRequest {
  readonly method: string;
  readonly path: string;
  readonly host: string | undefined;
  readonly origin: string | undefined;
  readonly authorization: string | undefined;
  /** Read only once the caller is authorized; `null` past the cap. */
  readonly readBody: () => Promise<string | null>;
  /** Aborted when the client leaves or the server stops. */
  readonly signal: AbortSignal;
}

export interface HttpResponse {
  readonly status: number;
  readonly body: unknown;
}

export type Route =
  | { readonly kind: 'health' | 'list' }
  | { readonly kind: 'describe' | 'run'; readonly slug: string };

const SCRIPT_PATH = /^\/v1\/scripts\/([a-z0-9][a-z0-9-]{0,99})(\/run)?$/u;
const BEARER = /^Bearer (\S+)$/u;

export function routeOf(path: string): Route | null {
  if (path === '/health') return { kind: 'health' };
  if (path === '/v1/scripts') return { kind: 'list' };
  const [, slug, run] = SCRIPT_PATH.exec(path) ?? [];
  if (slug === undefined) return null;
  return { kind: run === undefined ? 'describe' : 'run', slug };
}

export function methodOf(route: Route): 'GET' | 'POST' {
  return route.kind === 'run' ? 'POST' : 'GET';
}

export function bearerOf(authorization: string | undefined): string | null {
  return BEARER.exec(authorization ?? '')?.[1] ?? null;
}

/** A browser page reaching loopback through DNS rebinding keeps its own names. */
export function isKnownCaller(
  { host, origin }: Pick<HttpRequest, 'host' | 'origin'>,
  hosts: readonly string[],
): boolean {
  if (host === undefined || !hosts.includes(host.toLowerCase())) return false;
  return (
    origin === undefined || hosts.some((each) => origin === `http://${each}`)
  );
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The `input` of a run body; `null` for anything but `{ "input": {...} }`. */
export function parseRunBody(
  text: string,
): Readonly<Record<string, unknown>> | null {
  if (text.trim() === '') return {};
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(body) || Object.keys(body).some((key) => key !== 'input')) {
    return null;
  }
  const input = body['input'] ?? {};
  return isObject(input) ? input : null;
}

export function errorResponse(status: number, error: string): HttpResponse {
  return { status, body: { error } };
}

const HTTP_PORT = 80;

/** The `Host` values of this server; clients leave the default port out. */
export function allowedHosts(
  names: readonly string[],
  port: number,
): readonly string[] {
  return names.flatMap((name) => {
    const full = `${name}:${String(port)}`;
    return port === HTTP_PORT ? [full, name] : [full];
  });
}
