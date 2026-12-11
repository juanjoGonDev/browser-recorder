/** The part of the notice that says what to do; a short frame keeps it. */
export const NOTICE_ADVICE =
  'asked for a client certificate. Import one under Certificates, then assign it with c in the Library.';

function joinOrigins(origins: readonly string[]): string {
  const last = origins.at(-1) ?? '';
  if (origins.length === 1) return last;
  return `${origins.slice(0, -1).join(', ')} and ${last}`;
}

/** What to tell the user after a save that stored requests; null when none. */
export function certificateRequestNotice(
  origins: readonly string[],
): string | null {
  if (origins.length === 0) return null;
  return `${joinOrigins(origins)} ${NOTICE_ADVICE}`;
}
