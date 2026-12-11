/**
 * The most work a run log may redact: the canonical units of the variants and
 * the indexed runs of its typed values, its free text read twice, its URLs as
 * they can be written out (percent escapes included), plus a fixed work for
 * each text and each URL (see `redaction-work.ts`). Measured on the costliest
 * shapes (one long value, many short ones, text dense with URLs, URL fields
 * of CJK paths), this budget is about a fifth of a second of work on an idle
 * machine: far inside the 8 s save deadline, also under load. A pasted file
 * of 24,000 lines is under it.
 */
export const REDACTION_WORK_BUDGET = 4_000_000;

/** What a free-text field holds when its run was too large to redact. */
export const DEGRADED_TEXT = '[withheld]';

export const DEGRADED_WARNING =
  'The run was too large to redact in time, so the log withholds its text.';
