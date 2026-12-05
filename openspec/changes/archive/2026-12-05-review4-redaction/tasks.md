# Tasks: review 4, run log redaction redesign and CLI hang-up

- [x] R4-3: handle SIGHUP in the CLI like SIGTERM, exit 129 (RED first, child-process test).
- [x] R4-A: name the redaction budget and test the degraded log (RED first).
- [x] R4-B: normalize values once, with deduplication, variants, minimum length and length-preserving case folding (RED first).
- [x] R4-C: build one Aho-Corasick matcher over the folded variants with typed arrays (RED first, shared-prefix and duplicate inputs).
- [x] R4-D: rebuild free text from the original: secret ranges, URL spans, region rules, final safety pass (RED first, AC4-1 cases).
- [x] R4-E: bound the nested URL depth and trim wrappers in linear time.
- [x] R4-F: property-style fuzz test with a fixed seed, 20,000 values, 0 leaks.
- [x] R4-G: performance tests (24,000 lines, 100 fills) and the SIGTERM integration test.
- [x] R4-H: remove the dead code of the old approach.
- [x] R4-I: README "Run log" and SECURITY.md run-log paragraph.
- [x] R4-J: run the reviewer's fuzz probes, `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

## Apply notes

- Deviation from the existing tests: a span a typed value overlaps in the
  scheme (`https`, `https://site.test`) is now `[url]` instead of
  `[redacted]://site.test/cb` and `[redacted]/cb`. Both satisfy the spec
  scenarios (no credentials, query or fragment) and neither copies a character
  a secret covers.
- The budget is a count of characters (typed values plus free text), not a
  clock, so `buildRunLog` stays pure and deterministic.
- `collectTypedValues` returns the raw typed values; the matcher expands the
  variants (`variantsOf`) once per run log.

## Round 2: verify findings

- [x] R4-K (CRITICAL): keep every URL raw until the run-log builder: the decoder stops reducing marker URLs, step targets of `goto`, `wait-for-url` and `page-opened` reach the builder raw, and every URL field of `run.json` (step target, navigation, request, block) is redacted and reduced by the same original-text rule as free text, the whole field read as one URL (RED first: the verifier's five shapes through `buildRunLog`).
- [x] R4-L (CRITICAL and suggestion): add the forms a reduction leaves of a typed value as variants (the part before `?` or `#`, the part after the last `@` of it) and every URL span inside a value with its reduced forms, so a URL that arrives already shortened (the generated script prints reduced URLs) is still blanked (RED first).
- [x] R4-M: a fixed-seed property test over the URL fields, raw and already shortened, 0 leaks; the credentials and port forms of the typed-URL scenario through the URL fields.
- [x] R4-N (warning 1): a URL nested in any scheme, `about:` included, never keeps its userinfo, query or fragment (RED first).
- [x] R4-O (suggestion): a hit in a host blanks only a plain lower-case ASCII host whose parsed form equals the original text; any other host hit becomes `[url]`; a short non-ASCII value adds its IDNA (punycode) form (RED first).
- [x] R4-P (suggestion): case folding equates the 13 code points where lower-casing differs from simple case folding (`µ ϐ ϑ ϕ ϖ ϰ ϱ ϵ ẛ ι ͅ ᲀ ı`), length-preserving (RED first).
- [x] R4-Q (warning 2): check an upper bound of the variant work, from the raw values and the free text, before any variant is built; lower the budget so the worst case under it stays well under 1.5 s under load; keep the degraded path linear; tests that fail if the budget check or the marker neutralization is removed.
- [x] R4-R (warning 3): matcher tests for a match inherited through a failure link; remove the unreachable table growth.
- [x] R4-S (warning 6): the long-paste signal test sends a real SIGTERM to a child process (skipped on Windows).
- [x] R4-T (suggestion): decide the marker-adjacency case and write it down in the design.
- [x] R4-U (warnings 4 and 5): README "Run log", SECURITY.md run-log paragraph, the privacy text of the delta spec, and a MODIFIED cli block for the exit codes (129, 143).
- [x] R4-V: TDD evidence for round 1 and round 2 in `apply-progress.md`; run the verifier's and the reviewer's probes, `pnpm quality`, `pnpm test:coverage`, `pnpm build`.

R4-V note: on the owner's instruction the full suite (`pnpm quality`,
`pnpm test:coverage`) is left to CI; touched test files, the probes and the
pre-commit hook (eslint, typecheck, build) ran. Evidence is in
`apply-progress.md`.

## Round 3: verify findings

- [x] R4-W (CRITICAL): replace every URL form with the per-piece rule: the WHATWG pieces of each URL (scheme, host labels, port, path segments) are kept only when they share no run of 4 canonical characters with a typed value, checked as written and as shown, across separators and into 3 characters of the text around the URL; a blanked scheme, a run on separators only, a parse failure or a nested URL gives `[url]`; delete `value-forms.ts`, `reduce-url-span.ts`, `reduce-nested-url.ts` and `url-regions.ts` (RED first).
- [x] R4-X: one index of the 4-character runs of the values per run log, built in linear time (RED first).
- [x] R4-Y (warning 2): one canonical form for values and text: NFKC per character with its marks, full case folding, the dot above dropped, a backslash read as a slash, with a map back to the original text; every value and line matched as typed and trimmed (RED first).
- [x] R4-Z (warning 3): the shown view decodes punycode labels (a pure RFC 3492 decoder) and percent escapes (RED first).
- [x] R4-AA (warning 1): a step's page tag is cleaned with its address as one text, and its work is counted (RED first).
- [x] R4-AB (warning 4): `MAX_URL_LENGTH` (4,096) writes a longer URL as `[url]` without reading it; the bound counts percent-encoded growth and the cap; the budget is 4,000,000 after measuring (RED first).
- [x] R4-AC (suggestion 2): a `"` no longer ends a URL span and is wrapper punctuation at its end (RED first).
- [x] R4-AD: fuzz follow-ups: runs that cross from a URL into the text around it, a value whose trimmed form folds under 4 characters, an authority with credentials nested in a path (RED first).
- [x] R4-AE (warning 6, suggestions 1 and 3): the URL-field property test gains normalizing cases and the verifier's shapes A to E; a mutation-proof test for every step of the rule; a leading backslash.
- [x] R4-AF (suggestion 4): the long-paste signal test runs the product signal wiring (`runTuiApp`, the terminal's SIGTERM guard, the exit-after-saving deadline).
- [x] R4-AG (warning 5, suggestions 5 and 6): README "Run log", the SECURITY.md run-log paragraph, the design and the delta spec describe the per-piece rule, over-redaction, folding, marker adjacency and measured timings, and scope the privacy rule to free-text and URL fields.
- [x] R4-AH: TDD evidence, probe results and the over-redaction rate in `apply-progress.md`.

Round 3 note: on the owner's instruction the full suite (`pnpm quality`,
`pnpm test:coverage`, `pnpm test`) is left to CI; the run-log unit and
integration tests, the repository documentation tests, `pnpm deadcode`,
`pnpm deps:check`, the probes and the pre-commit hook ran on every commit.
