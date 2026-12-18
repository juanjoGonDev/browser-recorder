/** Longest AIA chain followed for one origin. */
export const MAX_ISSUER_HOPS = 3;
/** Chromium's per-certificate cap on CA Issuers URLs. */
export const MAX_ISSUER_URLS_PER_CERTIFICATE = 5;
export const PROBE_TIMEOUT_MS = 5000;
export const ISSUER_FETCH_TIMEOUT_MS = 5000;
export const MAX_ISSUER_REDIRECTS = 2;
export const MAX_ISSUER_BYTES = 65_536;
/** One deadline shared by every origin of a launch. */
export const COMPLETION_DEADLINE_MS = 10_000;
/** Keeps the hand-off line under the prelude's 2 MiB cap next to a 1 MiB pfx. */
export const MAX_EXTRA_CA_PEM_CHARS = 524_288;
