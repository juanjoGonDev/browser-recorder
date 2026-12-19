export interface ProbeTarget {
  readonly host: string;
  readonly port: number;
  /** Null for an IP host: Node warns (RFC 6066) when one is set. */
  readonly servername: string | null;
}

const DEFAULT_HTTPS_PORT = 443;
// The WHATWG parser canonicalizes IPv4 to dotted-quad and IPv6 to brackets.
const IPV4_HOST = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function parse(origin: string): URL | null {
  try {
    return new URL(origin);
  } catch {
    return null;
  }
}

export function probeTarget(origin: string): ProbeTarget | null {
  const url = parse(origin);
  if (url?.protocol !== 'https:') return null;
  const isIpv6 = url.hostname.startsWith('[');
  const host = isIpv6 ? url.hostname.slice(1, -1) : url.hostname;
  const isIp = isIpv6 || IPV4_HOST.test(host);
  return {
    host,
    port: url.port === '' ? DEFAULT_HTTPS_PORT : Number(url.port),
    servername: isIp ? null : host,
  };
}
