/**
 * The most characters of typed values (every variant counted) plus free text
 * a run log may redact. Redaction is linear, a few hundred nanoseconds a
 * character, so this stays about a second of work, far inside the 8 s save
 * deadline; a pasted file of 24,000 lines is well under it.
 */
export const REDACTION_WORK_BUDGET = 4_000_000;

/** What a free-text field holds when its run was too large to redact. */
export const DEGRADED_TEXT = '[withheld]';

export const DEGRADED_WARNING =
  'The run was too large to redact in time, so the log withholds its text.';
