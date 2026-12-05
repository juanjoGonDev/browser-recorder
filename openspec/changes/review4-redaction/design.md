# Design: redaction safe by construction

## Pipeline for one text

1. Values are normalized once per run log: deduplicated, expanded to variants
   (raw, each line, `encodeURIComponent`, browser path form, the reduced form of
   a web URL), cut to the minimum length of 4 and case-folded without changing
   the text length.
2. One Aho-Corasick automaton is built over the folded variants. It is stored
   in typed arrays (a hash table keyed by node and code unit), so building and
   scanning are linear and shared prefixes cost nothing extra.
3. A text is scanned in its ORIGINAL form (folded copy, same indices). The hits
   become merged secret ranges.
4. URL spans are found in the ORIGINAL text; wrapper punctuation stays outside.
5. The output is rebuilt from the original and never copies a character that a
   secret range covers:
   - text outside spans: secret ranges become `[redacted]`;
   - a span that no range touches: reduced as before (origin plus path, nested
     URLs reduced, at most 8 levels, the rest `[url]`);
   - a span a range covers entirely: part of the blanked range;
   - a span with ranges only in parts the reduction drops (userinfo, query,
     fragment): reduced as before;
   - a span with ranges only inside its path: the path hits are blanked in the
     original text, then the span is reduced;
   - a span with ranges only inside an ASCII host: reduced, then the hits are
     blanked in the reduced text (the host label case);
   - anything else (scheme, port, straddling a boundary, nested URLs with a
     hit, non-web schemes): `[url]`.
6. A final pass scans the produced text (markers hidden) and blanks any hit,
   which catches variants that normalization created.

## Why it is safe

Every character of the output is a marker, text outside every secret range, or
text derived from original characters outside every secret range, except the
host case, where the reduced host is the lower-cased original host and is
scanned again. The previous bugs came from blanking and then reducing, or from
searching reduced text only; here secrets are located on the original text and
URL structure is read from the original text, so neither can hide the other.

## Budget

The work is `characters of variants + characters of free text`. Over
`REDACTION_WORK_BUDGET` the log keeps its structured fields and replaces every
free-text field with a placeholder. The budget is a count, not a clock, so the
pure domain stays deterministic, and the linear matcher makes the count a bound
on time.

## CLI

`SIGHUP` joins `SIGINT` and `SIGTERM` on POSIX; its exit code is 128 + 1.
