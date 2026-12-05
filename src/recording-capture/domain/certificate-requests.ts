import {
  MAX_CERTIFICATE_ORIGINS,
  normalizeOrigin,
} from '../../shared/domain/certificate-assignment.ts';

/** Chromium's two errors for a site that requires a client certificate. */
const CLIENT_CERTIFICATE_ERRORS: ReadonlySet<string> = new Set([
  'net::ERR_BAD_SSL_CLIENT_AUTH_CERT',
  'net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED',
]);

/**
 * The run keeps twice the saved limit: the composition drops the origins that
 * the saved assignment covers afterwards, and the survivors must still fill
 * the saved limit.
 */
const MAX_COLLECTED_REQUESTS = MAX_CERTIFICATE_ORIGINS * 2;

/**
 * The https origin that asked for a client certificate, or null when the
 * failure is about anything else. The error text must match exactly: a longer
 * message is some other failure.
 */
export function certificateRequestOrigin(
  url: string,
  errorText: string,
): string | null {
  if (!CLIENT_CERTIFICATE_ERRORS.has(errorText)) return null;
  return normalizeOrigin(url);
}

/**
 * Adds an origin in first-seen order. Repeats, covered origins and anything
 * past the limit change nothing, and the same array comes back so a caller can
 * tell that nothing happened.
 */
export function addCertificateRequest(
  requests: readonly string[],
  origin: string,
  covered: readonly string[],
): readonly string[] {
  const isKnown = requests.includes(origin) || covered.includes(origin);
  if (isKnown || requests.length >= MAX_COLLECTED_REQUESTS) return requests;
  return [...requests, origin];
}
