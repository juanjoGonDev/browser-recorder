# Apply progress: review4-redaction

Strict TDD mode. Round 1 implemented R4-3 and R4-A to R4-J (merged at
3fd7e88). Round 2 closes the verify findings (R4-K to R4-V) on branch
`fix/review4-redaction-r2`.

## Round 1: TDD evidence (reconstructed)

Round 1 recorded no RED output. It was reconstructed by running the round-1
test files (from 3fd7e88) against the round-1 base 9bb2d30: 26 tests failed
and 95 passed, across 14 of 17 files.

| Task | RED test (file) | Failure against base 9bb2d30 |
| --- | --- | --- |
| R4-3 | hangup-cli.test.ts, process-interrupt-signals.test.ts, exit-code.test.ts, run-replay-command.test.ts | exits 129 on SIGHUP: SIGHUP is not handled; exit-code adds 128 to the signal number: no SIGHUP entry |
| R4-A | redaction-budget.test.ts | file fails to load: the budget module does not exist |
| R4-B | fold-case.test.ts, value-variants.test.ts, redact-values.test.ts | the first two fail to load (no module); redact-values: 11 tests fail on the new redactor API |
| R4-C | multi-pattern-matcher.test.ts | file fails to load: no matcher module |
| R4-D | redaction-cases.test.ts, clean-log-text.test.ts | 7 cases fail (wrapper punctuation, a head that is not a scheme character, `?x=1`, `:443`, `#f`, a URL turned into a marker); 2 clean-log-text cases fail (a value equal to the scheme) |
| R4-E | url-spans.test.ts | file fails to load: no span finder with wrapper trimming |
| R4-F | redaction-property.test.ts | 20,000 values: leaks found |
| R4-G | redaction-budget.test.ts (performance), long-paste-signal.test.ts | budget module missing |

## Round 2: TDD evidence

| Finding / task | RED test | Failure message seen before the fix |
| --- | --- | --- |
| W3 / R4-R | multi-pattern-matcher.test.ts "finds a pattern that ends inside a longer partial match that then breaks" | `expected [] to strictly equal [ [ 3, 5 ] ]`; redaction-cases: `expected 'login failed for Xs3cr3t-Value-mo!' to be 'login failed for X[redacted]-mo!'` (the inheritance mutated away) |
| CRITICAL / R4-K | run-log-url-fields.test.ts "reads credentials cut from the host in the original URL..." | `expected [ 'https://intranet.test/home', …(3) ] to strictly equal [ '[url]', '[url]', '[url]', '[url]' ]` |
| CRITICAL / R4-K | run-markers.test.ts "keeps the url of a request marker whole..." | `expected { kind: 'request', … } to match object { kind: 'request', … }` |
| CRITICAL / R4-K | clean-log-text.test.ts "reduces a field that holds one URL from its original text" | `TypeError: cleanLogUrl is not a function` |
| CRITICAL / R4-K | describe-step.test.ts "lets a caller place the url itself..." | `expected 'https://example.com/a' to be '<31:https://u:p@example.com/a?x=1#y>'` |
| CRITICAL / R4-L | value-variants.test.ts "adds the part a reduction keeps before a query or a fragment" | `expected [ 'MyPass#2024', 'MyPass%232024' ] to include 'MyPass'` |
| CRITICAL / R4-L | run-log-url-fields.test.ts "blanks what a reduction left of a value in a message the script printed" | `expected 'Blocked by the site at https://app.te…' to be 'Blocked by the site at https://app.te…'` |
| CRITICAL / R4-M | url-fields-property.test.ts "leaves no 4 characters of 3000 typed values in a URL field, raw or already reduced" | `expected [ …(3) ] to strictly equal []` |
| W1 / R4-N | clean-log-text.test.ts "drops the credentials of a web URL nested in an about URL" | `expected 'x about:/https://user:pw@inner.test/x' to be 'x about:/https://inner.test/x'` |
| Suggestion / R4-O | redaction-cases.test.ts "turns a hex IPv4 host a parser rewrites that a value touches into a marker" | `expected 'see https://222.173.190.239/x end' to be 'see [url] end'` |
| Suggestion / R4-O | value-variants.test.ts "adds the IDNA form of a short non-ASCII value" | `expected [ 'Café-Secret', 'Caf%C3%A9-Secret' ] to include 'xn--caf-secret-d7a'` |
| Suggestion / R4-P | fold-case.test.ts "folds µ like its upper case Μ, to μ" (13 cases) | each of the 13 code points failed; redaction-cases "blanks ıstanbul-Pw quoted in upper case as ISTANBUL-PW" |
| W2 / R4-Q | redaction-budget.test.ts "turns down a paste of line breaks before expanding it" | `TypeError: redactionWork is not a function`, then `expected 1032.046167 to be less than 300` |
| W2 / R4-Q | redaction-work.test.ts "is the length of the variants plus a fixed work for each text" | `expected 14 to be NaN` (TEXT_WORK missing); `TypeError: textWork is not a function` |
| W2 / R4-Q | clean-log-text.test.ts "never reads a private-use character of the text as a marker" (marker neutralization removed) | `expected 'a [redacted] b [url] c' to be 'a � b � c'` |
| W2 / R4-Q | redaction-budget.test.ts "counts a fixed work for each URL..." (textWork or URL_WORK removed from the wiring) | `expected +0 to be 128`; `expected 4 to be 68` |
| W2 / R4-Q | value-variants.test.ts "writes the path form of every character as the URL parser does" | `expected [ 'ab😀cd' ] to strictly equal []`: astral characters skipped the parser (fixed) |
| W6 / R4-S | long-paste-signal.test.ts "writes run.json before the save deadline after a real SIGTERM" | test timed out: the old child left without waiting for a signal |
| Probe follow-up | run-log-url-fields.test.ts "keeps no part of a typed URL that ends in wrapper punctuation, as a browser parses it" | `expected 'https://xn--gre)-wna7o/ …' not to contain 'gre)'`; line break inside the host: `... not to contain 'intranetabcd'` |

Tests written after their code, then checked by mutation: the budget-check
removal fails 6 budget tests; removing the marker neutralization fails 2
clean-log-text tests; dropping `textWork` or `URL_WORK` from the wiring fails
the URL-work test; removing a character from the path shortcut's regular
expressions fails the parser-equivalence test.

## Reconciliations and decisions

- URLs stay raw from the marker decoder and the step description to the
  builder; `describeStep(event, place)` defaults to the reducing writer, so
  every other caller keeps its output (describe-step, cli and replay tests pass).
- The generated script prints already reduced URLs; script generation was
  out of scope. Those URLs are covered by variants (what a reduction leaves,
  URL spans reduced, the whole text reduced).
- Host rule: only plain lower-case ASCII hosts that the parser keeps as
  written are blanked label by label; any other host hit is `[url]`.
- Fold: upper case then lower case, length-preserving. Length-changing maps
  (`İ` to `i̇`) stay out of scope, as in round 1.
- Marker adjacency is accepted (design.md, "Marker adjacency").
- Budget 3,000,000 with `TEXT_WORK` 48 and `URL_WORK` 64, checked before any
  variant is built.
- Owner instruction during round 2: the full suite (`pnpm quality`,
  `pnpm test:coverage`) is left to CI; only touched test files and the probes
  were run. The pre-commit hook (eslint, typecheck, build) ran on every commit.

## Probe results (round 2 head)

- fuzz-fields seeds 7, 8, 9 (30,000 cases): 0 URL-field leaks, raw and
  shortened input; free text 0 with the precise oracle (5 flags with the
  coarse oracle, where the window occurs elsewhere in the URL).
- fuzz-free seeds 11, 22, 33, 44, 55 (100,000 cases): 4 flags, all a 3-character
  inserted form next to a template slash (below the 4-character minimum);
  the verifier saw the same class (5) at round 1.
- fuzz-seams seeds 101, 202, 303 (60,000 cases): 0 in every family except
  `hostLabel-absent` (191, the value is absent from the text by construction)
  and `caseFold-fullcase` (81, length-changing maps, out of scope);
  `caseFold-oddfold` went from 245 to 0.
- Reviewer probes: fuzz-cross 0 of 20,000; fuzz-values 0 leaks of 21,455
  values; fuzz-urls 0 leaks of 38,849 texts.
- Work-bound fuzz: 0 under-estimates in 200,000 values.
- Performance at the 3,000,000 budget: worst shape about 0.3 s at load 48;
  about 0.9 s with six concurrent copies; the 24,000-line paste takes 70 to
  170 ms; 100 fills of 43 KiB take about 20 ms.
