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
