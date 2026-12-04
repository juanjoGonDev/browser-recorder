import { isFetchableIssuerUrl } from './issuer-url.ts';
import { MAX_ISSUER_URLS_PER_CERTIFICATE } from './trust-limits.ts';

const CA_ISSUERS_PREFIX = 'CA Issuers - ';
const URI_PREFIX = 'URI:';

/** Node quotes a value as JSON when it holds characters it cannot print raw. */
function unquote(value: string): string | null {
  if (!value.startsWith('"')) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function uriOf(line: string): string | null {
  if (!line.startsWith(CA_ISSUERS_PREFIX)) return null;
  const general = unquote(line.slice(CA_ISSUERS_PREFIX.length));
  if (general?.startsWith(URI_PREFIX) !== true) return null;
  return unquote(general.slice(URI_PREFIX.length));
}

/** The first fetchable "CA Issuers" URLs of an AIA value, in order. */
export function caIssuersUrls(
  infoAccess: string | undefined,
): readonly string[] {
  if (infoAccess === undefined) return [];
  return infoAccess
    .split('\n')
    .map(uriOf)
    .filter((url): url is string => url !== null && isFetchableIssuerUrl(url))
    .slice(0, MAX_ISSUER_URLS_PER_CERTIFICATE);
}
