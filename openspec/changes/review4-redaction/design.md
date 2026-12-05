# Design: redaction safe by construction

## Where URLs come from

Every URL reaches the run-log builder as it came. The marker decoder
(`run-markers.ts`) keeps the URL of a navigation, a request and a block raw,
and a step target of `goto`, `wait-for-url` and `page-opened` is described
with its raw URL (`describeStep(event, place)` takes the function that writes
a URL; the TUI keeps passing the reducing one, so its output does not change).
The builder cleans each URL field with `cleanLogUrl`: the whole field is one
URL span, redacted and reduced by the same rule as a URL inside free text.

The generated script prints already reduced URLs in its own messages and
markers, and this change does not touch it. Those URLs are covered by the
variants: what a reduction leaves of a value is itself a variant (below).

## Pipeline for one text

1. Values are normalized once per run log: deduplicated, then expanded to
   variants. A value gives its texts (itself, or each line of a multi-line
   value, plus the whole value when a line is shorter than 4). Each text gives
   its forms: itself; what a reduction keeps of it (the part before the first
   `?` or `#`, and of that the part after the last `@`); and, when it holds
   `://`, every URL span inside it, reduced, and reduced with nested URLs
   reduced too, keeping only web (http, https) results. Each form adds itself,
   its `encodeURIComponent` form and its browser path form. A short one-line
   non-ASCII value adds its IDNA host form when that is a plain host. Variants
   shorter than 4 are dropped, and the rest are case-folded without changing
   their length (upper case, then lower case, which also equates the 13 code
   points where lower-casing alone differs from simple case folding; a fold
   that would change the length keeps the character as it is).
2. One Aho-Corasick automaton is built over the folded variants. It is stored
   in typed arrays: a node's transitions sit in a hash table keyed by node and
   code unit, except a child that is the next node in creation order, which
   sits in a per-node array. Patterns are inserted one after the other, so
   most children are chain children, and long values skip the hash table
   almost entirely. Every pattern is folded through one buffer. A node
   inherits the longest output of its failure link, so a pattern that ends
   inside another one is still found.
3. A text is scanned in its ORIGINAL form (folded copy, same indices). The hits
   become merged secret ranges.
4. URL spans are found in the ORIGINAL text; wrapper punctuation stays outside.
   A URL field is one span from its first to its last character.
5. The output is rebuilt from the original and never copies a character that a
   secret range covers:
   - text outside spans: secret ranges become `[redacted]`;
   - a span that no range touches: reduced (origin plus path, URLs nested in
     any scheme, `about:` included, reduced too, at most 8 levels, the rest
     `[url]`);
   - a span a range covers entirely: part of the blanked range;
   - a span with ranges only in parts the reduction drops (userinfo, query,
     fragment): reduced as before;
   - a span with ranges only inside its path: the path hits are blanked in the
     original text, then the span is reduced;
   - a span with ranges only inside its host: blanked label by label only when
     the host is plain lower-case ASCII (`[a-z0-9.-]`, an optional port) and
     the URL parser keeps it as written; any other host (`0xDEADBEEF`, upper
     case, IDNA) is `[url]`;
   - anything else (scheme, port, straddling a boundary, nested URLs with a
     hit, non-web schemes): `[url]`.
6. A final pass scans the produced text (markers hidden as the private-use
   characters U+E000 and U+E001) and blanks any hit, which catches variants
   that normalization created. Either character in the original text is
   written as U+FFFD, so the text can never forge a marker.

## Why it is safe

Every character of the output is a marker, text outside every secret range, or
text derived from original characters outside every secret range, except the
host case, where the reduced host is the original host (the parser keeps it as
written) and is scanned again. The previous bugs came from blanking and then
reducing, or from searching reduced text only; here secrets are located on the
original text and URL structure is read from the original text, so neither can
hide the other. Reducing a URL before the run log saw it (the first round's
decoder and step targets) was the same bug one layer up, which is why every
URL now arrives raw.

## Marker adjacency

A marker next to kept text can form a string that a typed value also forms:
the value `]abcd` and the output `[redacted]abcd`. This is accepted. The
marker is fixed public text, so the match is made of public characters plus
characters of the original that no secret range covers; no character of the
value is copied out of a place where the value was. Blanking such matches
would make the final pass loop on its own markers and blank ordinary text.

## Budget

The work of a run log is the free text and URL fields it would clean (their
characters, plus a fixed `URL_WORK` per URL in free text and per URL field)
plus an upper bound of the characters of every variant of every distinct
typed value, plus a fixed `TEXT_WORK` per text of a value and per form.
`redaction-work.ts` reads each value once to get that bound, without building
any variant, and stops reading once the budget is passed, so a large paste
costs no more than the budget to turn down. The two fixed amounts reflect the
measured cost of building, folding and inserting one short text and of parsing
one URL. Over `REDACTION_WORK_BUDGET` (3,000,000) the log keeps its structured
fields and replaces every free-text and URL field with a placeholder; the
degraded path is linear in the size of the input. The budget is a count, not
a clock, so the pure domain stays deterministic. Measured on the costliest
shapes (one long value, many distinct short values, text dense with URLs) the
budget is about a third of a second, and under a second with several other
replays loading the machine, far inside the 8 s save deadline.

## CLI

`SIGHUP` joins `SIGINT` and `SIGTERM` on POSIX; its exit code is 128 + 1. The
exit-code requirement now lists 129 and 143 next to 0, 1, 2 and 130.
