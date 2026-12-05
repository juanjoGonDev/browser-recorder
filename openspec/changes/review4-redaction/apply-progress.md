# Apply progress: review4-redaction

Strict TDD mode. Round 1 implemented R4-3 and R4-A to R4-J (merged at
3fd7e88). Round 2 closes the verify findings (R4-K to R4-V) on branch
`fix/review4-redaction-r2`. Round 3 closes the round-2 verify findings
(R4-W to R4-AH) on branch `fix/review4-redaction-r3`.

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

## Round 3: TDD evidence

| Finding / task | RED test | Failure message seen before the fix |
| --- | --- | --- |
| W2 / R4-Y (04616b4) | canonical-text.test.ts (new module); redaction-cases.test.ts full-case echoes | `Cannot find module '.../canonical-text.ts'`; `expected 'error STRASSE-ADMIN1 end' to be 'error [redacted] end'`, the same for `WEISS-KENNWORT`, `İNCİ-SECRET`, `i̇nci-secret`; trim: `expected 'searched nW22eemW3W.' to be 'searched [redacted].'` |
| W3 / R4-Z (62a17f0) | decode-url-piece.test.ts | `Cannot find module`; then triangulation against `node:url` `domainToUnicode` on 3,000 random hosts: `expected [ 'xn--xzxx-0ra960c7s1n', …(2) ] to strictly equal []` (first-delta bias bug, fixed) |
| R4-X (638f381) | gram-index.test.ts | `Cannot find module '.../gram-index.ts'` |
| CRITICAL / R4-W (cffd202) | redact-url.test.ts; clean-log-text and redaction-cases expectations | `Cannot find module '.../redact-url.ts'`; the old expectations failed as designed (a nested URL is now `[url]`, a value across parts blanks pieces) and work tests were pinned to literal numbers (`expected 76 to be 62` before the update) |
| W4 / R4-AB (a79c0e4) | redaction-budget.test.ts "writes a URL longer than the cap as a marker", "counts what percent-encoding adds to a URL field"; clean-log-text cap | `expected 'https://a/[url]' to be '[url]'` (356 ms); `expected +0 to be 1600`; `expected 'https://shop.test/b' to be '[url]'` |
| Suggestion 2 / R4-AC (1cf4197) | url-spans.test.ts, clean-log-text.test.ts double quote | `expected [ 'https://xn---' ] to strictly equal [ Array(1) ]`; `expected 'navigated to "[url]"v,ww-h2e.shop.tes…' to be 'navigated to "https://xn---"v,ww-h2e.…'` |
| R4-AD context (f75d802) | redaction-cases "checks the runs a URL forms with the free text around it" | `expected 'Blocked by the site at https://shop.t…' to be 'Blocked by the site at https://shop.t…'` (`KZ@` kept before a trimmed `!`) |
| W1 / R4-AA (64052b7) | run-log-url-fields "reads a value across the page tag / the tag and the scheme of a step target" | `expected '[page2] https://shop.test/a' to be '[[redacted]] https://shop.test/a'`; `expected '[page2] [url]' to be '[pag[redacted][url]'` |
| R4-AD whitespace (9bc3a87) | redaction-cases "keeps the whitespace of a value that is too short without it"; value-variants | `expected 'https://shop.test/p/%20J~K' to be 'https://shop.test/p/[redacted]'`; `expected [] to strictly equal [ ' J~K', '%20J~K' ]`; `expected [ 'nW22eemW3W' ] to strictly equal [ ' nW22eemW3W ' ]` |
| R4-AD fold under 4 (4f0f738) | redaction-cases "keeps the whitespace of a value that folds too short without it"; redaction-work "counts twice a value that is matched trimmed too" | `expected 'x K𝒳% y' to be 'x[redacted] y'` (`K𝒳%` is 4 UTF-16 units and folds to `kx%`) |
| R4-AD nested authority (941a402) | redact-url "turns an authority with credentials nested in the path into a marker" | `expected 'https://a.test/p//user:pw@b.test/x' to be 'https://a.test/p/[url]'` |

Tests written after their code, then checked by mutation (a scratch copy of
the tree, the run-log unit and integration tests): 30 mutants of the new
design, 22 killed by the tests above. The 8 survivors each got a test that
fails against it (febccfb): the shown view only (`checks a host label as
written and as shown`), the text before a URL removed, a run on separators
only ignored, the final pass removed (`blanks a value that writing a control
character as a dot forms`), the page tag's work not counted, the URL-field cap
removed (`never reads a URL field past the cap`), the backslash fold of a
non-ASCII chunk removed (fullwidth and small reverse solidus), punycode not
decoded. After: 30 of 30 killed, plus `trimmed copies not counted` and
`trimmed form not added` (4f0f738), and the round-2 mutants `TEXT_WORK 0`
(4 tests) and its new-design sibling `grams not counted` (1 test).

The URL-field property test (84eaa14) has 11 normalizing cases and the
verifier's shapes A to E (300 values each) with an oracle independent of the
production code (NFKC, JavaScript case mapping, `node:url` `domainToUnicode`).
Its RED proof is the round-2 verify report (1,287 to 1,999 leaks of 2,000 per
shape); against mutants it fails for: the shown view removed (3), punycode not
decoded (3), the ASCII backslash fold removed (1), the dot above kept (2),
lower case only (1), NFKC removed (1).

The long-paste signal test (6597499) now runs `runTuiApp` with the real
process: the old child passed with the terminal's SIGTERM guard removed and
with the app leaving without saving; the new one fails on both.

## Round 3: reconciliations and decisions

- URL forms are gone. The rule checks what is written, in canonical form, as
  written and as shown, so it needs no model of what a parser does to a value.
- Over-redaction is accepted and documented: a piece that shares a run of 4
  characters with any typed value is blanked, even when the value is not in
  the URL.
- Values are matched as typed and trimmed (both), because a trimmed text can
  fold under 4 characters while the text as typed does not. Gram sources are
  the value as typed, whose runs include those of any part of it.
- A URL nested in a path (another `scheme://`, or `//` before a segment with
  `@`) ends the kept path; the rest is `[url]`.
- Marker adjacency stays accepted, now documented in README and SECURITY.md.
- Budget 4,000,000 (was 3,000,000): the gram index and the doubled reads
  raised the paste's work; `TEXT_WORK` 48, `URL_WORK` 128 (was 64).
- Residuals, documented in the design: an IPv4 host in hex or short form is
  shown in dotted decimal and kept; conjoining Hangul jamo are compared jamo
  by jamo.
- Owner instruction: the full suite is left to CI.

## Probe results (round 3 head, 941a402)

- Verifier shapes A to E (`fuzz-shapes.ts`, 2,000 each, 8 families with the
  two controls): 0 leaks in every family.
- IDN and full-case families (`fuzz-shapes2.ts`, 8 x 2,000): 0 in every family.
- Flow fuzz (`fuzz-flows.ts`, seeds 11, 22, 33, 44, 55): 206,668 cases, 1 flag,
  0 URL-token survivals. The flag: value `ZYQZWY-Ka.test.:443/İΩ\n` typed as an
  address; the parser drops `:443` and the line feed, so `/İΩ` (3 characters
  of the value) stays next to `.`; the oracle's 4-character window holds the
  line feed that no field contains.
- URL-field fuzz (`fuzz-urlfield.ts`, seeds 101 to 505): 100,000 cases, 0 URL
  token survivals (2 before 941a402), 1 free-text flag (11 before 4f0f738): a
  text with no `scheme://`, so no URL span, where a 4-character run of a value
  also stands on its own; plain free text blanks whole values only.
- Round-1 probes: `fuzz-free` 100,000 cases, 0 leaks; `fuzz-seams` 60,000
  cases, 0 leaks in every family (`caseFold-fullcase` and `hostLabel-absent`
  included, 81 and 191 at round 2).
- Work bound (`fuzz-work`, `fuzz-work2`, `fuzz-work3`): 0 under-estimates in
  440,000 values; edge-whitespace detection: 0 misses in 500,000 values.
- Over-redaction (`overredaction.ts`, 20,000 URLs per family that hold no typed
  value, share of URLs that lost at least one piece): random 12-character
  passwords 0.02%; a full name and a password 0.01%; a search phrase 6.68%; an
  e-mail at a domain the URLs do not use 32.88% (its `.test` blanks every
  `test` label); an e-mail at the domain the URLs use 69.79%.
- Performance at the 4,000,000 budget (load average about 7, three runs each,
  largest size under the budget): one long value 108-115 ms; many distinct
  short values 152-207 ms; many short typed URLs with wide characters
  161-176 ms; free text dense with web URLs 137-148 ms; the 24,000-line paste
  106-110 ms; nested and wide-character URLs 8-25 ms; the verifier's W4 input
  (a 3,000,000-character `goto`) 0-2 ms, step target `[url]`; a run over the
  budget degrades in 0-23 ms.
