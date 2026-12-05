# Design: redaction safe by construction

## Where URLs come from

No URL is reduced on its way to the run-log builder: the marker decoder
(`run-markers.ts`) keeps the URL of a navigation, a request and a block as the
generated script printed it (already reduced to origin and path), and a step
target of `goto`, `wait-for-url` and `page-opened` is built from the raw URL
of the recording. The builder cleans each URL field with `cleanLogUrl`: the whole
field is one URL span, cleaned by the same rule as a URL inside free text. A
step target on a page other than the first is its page tag (`[page2] `, from
`pageTagOf` in `describe-step.ts`) and its URL read as ONE text, the URL as its
span, so a value across the tag and the URL is found; the TUI output of
`describeStep` does not change.

The generated script prints already reduced URLs in its own messages and
markers, and this change does not touch it. The per-piece rule below does not
depend on what form a URL arrives in, so those URLs need nothing special.

Round 3 stops modelling the forms a URL parser can give a value (cut at `?`,
`#` or `@`, IDNA host form, schemeless parse). Every such model missed a
normalization (a trimmed space, a default port, `@` in a path, a partial IDN
label). The rule now checks what is written instead of predicting it.

## Canonical form

Values and text are compared in one canonical form (`canonical-text.ts`):
each character with the combining marks after it is NFKC-normalized, then
folded code point by code point (lower case, upper case, lower case: `ß`, `ẞ`
and `SS` are all `ss`, `ﬀ` is `ff`). The dot above that `İ` lower-cases to is
dropped, so `İ`, `I` and `i` are one letter, and a backslash is a slash, as a
URL parser reads it. The form can be longer or shorter than the text, so a
scanned text keeps, for each canonical unit, the range of the original
character it comes from, and a match maps back to whole original characters.
ASCII takes a table lookup; other code points are memoized.

## Pipeline for one run log

1. Values are prepared once (`prepareValues`): deduplicated, then each value
   gives its texts: the value as typed and without the whitespace around it
   (when that differs), or for a multi-line value each line the same way, plus
   the whole value when a line is too short to be a secret. Each text adds its
   `encodeURIComponent` form and its browser path form. These are the PATTERNS
   for free text. The value as typed, and its percent-decoded form when it
   differs, are the GRAM sources for URL pieces. Everything is put in canonical
   form; texts shorter than 4 canonical units are dropped.
2. One Aho-Corasick automaton is built over the patterns (typed arrays, chain
   children, failure-link output inheritance, unchanged from round 1), and one
   open-addressing hash set holds every run of 4 canonical units of the gram
   sources (`gram-index.ts`). Both are built once per run log, in time linear
   in their input.
3. A free text is scanned in canonical form; the hits become merged ranges of
   the ORIGINAL text.
4. URL spans are found in the original text (`url-spans.ts`): from a
   `scheme://` up to the next whitespace, `<` or `>`; trailing `'`, `"`, a
   backtick, `,`, `.`, `;`, `:`, `!`, `?`, `]`, `}` and an unmatched `)` stay
   outside. A `"` inside a span does not end it: a host may hold one, and its
   query must not be left in free text.
5. The output is rebuilt from the original text:
   - text outside spans: the ranges become `[redacted]`;
   - a span a range covers entirely: part of the blanked range;
   - any other span: rebuilt piece by piece (`redact-url.ts`, below), or `[url]`.
6. A final pass scans the rebuilt text with markers hidden as the private-use
   characters U+E000 and U+E001, and blanks any hit. It catches a value the
   rebuild forms, such as a control character written as `·`. Either
   private-use character in the original is written as U+FFFD, so the text can
   never forge a marker.

## The per-piece URL rule

`urlTokensOf` (`url-pieces.ts`) parses the span with the WHATWG parser and
lists what the log may keep:

- `http` and `https`: the scheme, `://`, each host label (an IPv6 host is one
  piece), `:` and the port when the parser keeps one, then each path segment
  with a `/` before it;
- `about`: the scheme, `:` and each path segment;
- any other scheme: the scheme and `:` alone, as its rest can be an inline
  payload or a local path.

Credentials, query and fragment are never among the tokens. A URL nested in
the path (another `scheme://`, or a `//` whose next segment holds `@`) ends
the kept path; the rest is `[url]`. Pieces are the scheme, labels, port and
segments; `://`, `:`, `.` and `/` are separators. Each token has two views:
as the parser serializes it, and as a browser shows it (punycode labels
decoded by a pure RFC 3492 decoder, percent escapes decoded, invalid UTF-8 as
U+FFFD).

For each view, the tokens are written one after the other in canonical form,
with up to 3 characters of the free text before and after the span as
non-piece tokens (none after a nested URL, which is followed by a marker).
Every window of 4 canonical units that is a run of a typed value blanks every
piece it touches. Then:

- a window that touches no piece (separators and surrounding text only)
  makes the whole URL `[url]`, as nothing can be blanked for it;
- a blanked scheme makes the whole URL `[url]`;
- a URL that does not parse, or is longer than `MAX_URL_LENGTH` (4,096), is
  `[url]` without being read.

The URL is written from the emitted tokens, `[redacted]` for each blanked
piece (consecutive markers merge), `[url]` after a nested URL.

## Why it is safe

Every character the rule writes for a URL is a separator, a marker, or a
character of a piece that was checked, in canonical form, in the very form it
is written (and in the form a browser shows it), together with its neighbors
up to 3 characters away, including the free text around the span. A run of 4
characters of a typed value in the output would be a window that the check
saw and blanked. No prediction of what a parser does to a value is involved:
trimming, port removal, host lower-casing, IDNA, `..` resolution and `\` to
`/` all happen before the check, because the check reads the parser's output.
Outside spans, characters a pattern covers are never copied, and the final
pass rescans the whole result.

Gram sources are the value as typed: a trimmed text and any part of the value
are substrings of it, so their runs are already indexed.

## Over-redaction

The rule blanks a piece that shares any run of 4 characters with any typed
value, even when the value itself is not in the URL. This is accepted: losing
part of an address is the price of never keeping part of a value. Measured
(probe `overredaction.ts`, 20,000 URLs per family that hold no typed value):

| Typed values | URLs that lost a piece |
| --- | --- |
| three random 12-character passwords | 0.02% |
| a full name and a password | 0.01% |
| a search phrase (`red running shoes`) | 6.68% |
| an e-mail at a domain the URLs do not use (`@mailbox.test`) | 32.88% (`.test` blanks every `test` label) |
| an e-mail at the domain the URLs use (`@example.com`) | 69.79% |

The last two rows are the run `.com` (or `.test`): a separator and a short
label form a run of the e-mail, so that label is blanked in every address of
that domain.

## Marker adjacency

A marker next to kept text can form a string that a typed value also forms:
the value `]abcd` and the output `[redacted]abcd`. This is accepted. The
marker is fixed public text, so the match is made of public characters plus
characters of the original that no pattern covers; no character of the value
is copied out of a place where the value was. Blanking such matches would make
the final pass loop on its own markers and blank ordinary text.

## Residuals

- An IPv4 host written in hex, octal or short form (`0xDEADBEEF`) is shown in
  dotted decimal (`222.173.190.239`). The digits are another spelling of the
  same number and share no run with the value, so they are kept.
- Conjoining Hangul jamo are not combining marks, so canonical form compares
  them jamo by jamo: a value typed as conjoining jamo does not match the same
  syllables precomposed.
- Values shorter than 4 canonical units are not blanked, by design.

## Budget

The work of a run log is counted before any of it is done
(`redaction-work.ts`):

- for each distinct typed value, an upper bound of the canonical units of its
  patterns and of its indexed runs (three times the canonical length when the
  value holds a `%`, as decoded text is indexed too), each text twice when it
  is also matched trimmed, plus `TEXT_WORK` (48) per text; read in one pass,
  without building anything;
- for each free text, twice its canonical length (the scan and the final
  pass), and when it holds URLs twice its percent-encoded length too, plus
  `URL_WORK` (128) per URL;
- for each URL field, twice its canonical plus percent-encoded length plus
  `URL_WORK`, or `URL_WORK` alone past `MAX_URL_LENGTH`, which is never read;
  a step target's page tag counts as free text.

The count stops once it passes the budget, so a large paste costs no more
than the budget to turn down. Over `REDACTION_WORK_BUDGET` (4,000,000) the log
keeps its structured fields and replaces every free-text and URL field with a
placeholder; the degraded path is linear in the size of the input. The budget
is a count, not a clock, so the pure domain stays deterministic. Measured on
an idle machine, the costliest shapes under the budget (a 24,000-line paste,
one long value, many short values, text dense with URLs, wide characters)
build in 0.1 to 0.25 s, far inside the 8 s save deadline.

## CLI

`SIGHUP` joins `SIGINT` and `SIGTERM` on POSIX; its exit code is 128 + 1. The
exit-code requirement now lists 129 and 143 next to 0, 1, 2 and 130.
