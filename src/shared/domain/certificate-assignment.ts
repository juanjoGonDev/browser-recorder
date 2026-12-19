/**
 * The only certificate data a recording stores: a vault id and the origins the
 * certificate is offered to. No label, subject or secret ever lives here.
 */
export interface CertificateAssignment {
  readonly id: string;
  readonly origins: readonly string[];
}

export const MAX_CERTIFICATE_ORIGINS = 32;

export type OriginsError =
  'empty' | 'invalid-origin' | 'not-https' | 'too-many' | 'wildcard-origin';

export type ParsedOrigins =
  | { readonly isValid: true; readonly origins: readonly string[] }
  | { readonly isValid: false; readonly error: OriginsError };

type OriginClassification =
  | { readonly origin: string }
  | { readonly error: 'invalid-origin' | 'not-https' | 'wildcard-origin' };

const ORIGIN_SEPARATORS = /[\s,]+/u;

// The engine offers a certificate by the exact origin of each request, so a
// wildcard host, which URL accepts, would never match.
function classifyOrigin(text: string): OriginClassification {
  if (!URL.canParse(text)) return { error: 'invalid-origin' };
  const url = new URL(text);
  if (url.protocol !== 'https:') return { error: 'not-https' };
  if (url.hostname.includes('*')) return { error: 'wildcard-origin' };
  return { origin: url.origin };
}

/** Lowercases host, drops the default port and strips path, query and fragment. Null when not https. */
export function normalizeOrigin(text: string): string | null {
  const result = classifyOrigin(text.trim());
  return 'origin' in result ? result.origin : null;
}

/** Parses a user-typed origins field: commas or whitespace separate, paths are stripped. */
export function parseOriginsText(text: string): ParsedOrigins {
  const entries = text
    .split(ORIGIN_SEPARATORS)
    .filter((entry) => entry.length > 0);
  const origins = new Set<string>();
  for (const entry of entries) {
    const result = classifyOrigin(entry);
    if ('error' in result) return { isValid: false, error: result.error };
    origins.add(result.origin);
  }
  if (origins.size === 0) return { isValid: false, error: 'empty' };
  if (origins.size > MAX_CERTIFICATE_ORIGINS)
    return { isValid: false, error: 'too-many' };
  return { isValid: true, origins: [...origins] };
}

/** User origins first, then derived ones, de-duplicated and capped. */
export function mergeOrigins(
  userOrigins: readonly string[],
  derivedOrigins: readonly string[],
): readonly string[] {
  return [...new Set([...userOrigins, ...derivedOrigins])].slice(
    0,
    MAX_CERTIFICATE_ORIGINS,
  );
}
