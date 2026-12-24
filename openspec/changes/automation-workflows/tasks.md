# Implementation plan

Each task starts from a failing test (RED), then the minimum code (GREEN), then
a clean-up (REFACTOR), inside the hexagonal boundaries of AGENTS.md. Tasks run
in order and one work package is one commit group in a single pull request.
Delivered by earlier pull requests (workflow model, inputs, conditions,
pick-first, repeat, editing, MCP, certificates) is not listed; see the
proposal.

## 1. Result contract (shared domain)
- [x] Add `assert` and `extract` to `RecordingEvent`, `flattenSteps`, `describe-step` and `step-kinds`; unique names across the tree.
- [x] Widen `RecorderTools.schemaVersion` (`recorder-tools.ts`, `recording-view.ts`) to `2 | 3 | 4` and update `step-schemas.ts`, `condition-schemas.ts`, `insight-tools.ts`, `tool-catalog.ts`; `ResultName` reuses `INPUT_NAME_PATTERN` from shared, and `inputs-prelude.ts` gets it from the shared value.
- [x] Strict parsing in `script-library` (`parse-recording` and friends): transforms, windows, limits, regex length; schema version 4 only when results exist; byte-identical otherwise.
- [x] Evaluate-edit and tab-order rules accept the new steps; `recording-summary` lists results.

## 2. Evaluation in the script
- [x] RED/GREEN: multiple matches with `multiple: null` is `ambiguous-locator`; `assert` over a result reference; boolean and ISO date parsing; `count` single window; repeat last iteration.
- [x] `result-prelude`: element wait, sources (text, value, attribute, count, exists), `multiple`, required/optional, sensitive-source guard.
- [x] Transforms (trim, collapse-whitespace, lowercase, match, number, money, date) with the shared conformance table run against the prelude.
- [x] Render `assert` through the existing condition observation and `extract` through the prelude; `onFalse: stop`; untaken branches emit `skipped`.
- [x] Print `::result` markers; recording without results generates byte-identical scripts.

## 3. Parent protocol and run log
- [x] Parse `::result` in `run-markers`: bounds, declared names, duplicates, type match; fold into `RunObservations`.
- [x] Run log version 2 with redacted results and partial marking; v1 still readable.
- [x] Envelope type and pure builder (`resultsVersion` 1, `kind` `assert`/`extract`) in `src/shared/domain/`; redaction reused through a `ResultRedactor` port wired in `src/composition/`; typed values, URL queries and `error.message`; coincidental-match rules; size limits.
- [x] Bump `RUN_LOG_VERSION` to 2 and widen its reader and types.

## 4. CLI
- [x] Human `results` block after the summary.
- [x] `--json`: one envelope on stdout, everything else on stderr; exit codes unchanged; help text.
- [x] RED: `--json` with `onFalse: 'stop'` and a false assertion exits 4; required not-found exits 1, never 3.
- [x] Exit code 4 for a false assertion, with failure and cancel precedence; update `openspec/specs/cli` on archive.
- [x] Headless fixture tests: pass, false, missing optional, required not-found, parse-failed, list, cancel.

## 5. MCP
- [x] Extend `replay_recording`, `get_last_run` and output schemas with the envelope; `describe_recording` lists results without literals.
- [x] Strict validation and editing guide for `assert` and `extract`, with examples; edit permission, revision check and undo covered by tests.
- [x] Redaction regression test across `describe`, `get_recording`, replay results and errors.

## 6. TUI authoring
- [x] Tree labels and recording summary for results.
- [x] Typed forms for assert and extract (locator typed by hand, source, transform slots with locale presets, required, window; type follows the transforms), validated through the loader. Picking from existing targets is not built.
- [x] Single-step preview in an isolated session showing status and redacted value.

## 7. Local automation server
- [x] New `automation-server` feature: pure routes, request/response validation, auth decision; ports `PublishedRuns` and `Clock` (the token is read by an adapter, with no port).
- [x] RED: `serve` refuses to start without a token (env or file) and exits non-zero.
- [x] `node:http` adapter and `serve` command (`--host`, `--port`, `--publish`); token from env or file; refuse to start without one; loopback default.
- [x] `/health`, list, describe and synchronous run with the status contract (200, 400, 401, 404, 409, 413, 429, 503); tests on a real loopback server on port 0.
- [x] Deadlines, one run at a time with bounded wait, body/result caps, rate limit; inputs cannot change a URL origin and redirects are not restricted; clean shutdown and cancellation settle exactly once.
- [x] Documentation: running `serve` locally and calling it from n8n (Schedule Trigger, HTTP Request, IF on `output`), no Docker needed.
- [ ] Asynchronous mode (`202`, poll, cancel, bounded retention), only if the owner asks.

## 8. Optional Docker packaging (never blocks the rest)
- [ ] Non-root image with bundled Chromium and a Compose example; smoke test headless on each platform before claiming support. Skip freely.

## 9. Reconciliation and quality
- [x] Reconcile specs, design and apply-progress; update README, SECURITY and `.dependency-cruiser.json` only to add the new feature, never to weaken it.
- [x] Run `pnpm quality`, `pnpm test:coverage` and `pnpm build`; record results.
- [x] Bump `package.json` per `scripts/release-impact-policy.ts` (minor, runtime feature).
