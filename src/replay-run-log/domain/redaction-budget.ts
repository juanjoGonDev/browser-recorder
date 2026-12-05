/**
 * The most work a run log may redact: the characters of the variants of its
 * typed values and of its free text, plus a fixed work for each text and
 * each URL (see `redaction-work.ts`). Measured on the costliest shapes (one
 * long value, many short ones, text dense with URLs), this budget is about a
 * third of a second of work, and stays under a second on a machine loaded by
 * several other replays: far inside the 8 s save deadline. A pasted file of
 * 24,000 lines is under it.
 */
export const REDACTION_WORK_BUDGET = 3_000_000;

/** What a free-text field holds when its run was too large to redact. */
export const DEGRADED_TEXT = '[withheld]';

export const DEGRADED_WARNING =
  'The run was too large to redact in time, so the log withholds its text.';
