# Proposal: Replay run log and site-block detection

## Intent

An F5 WAF answered a replay with its block page ("The requested URL was rejected… support ID"). The user saw only a 30 s `wait-for-url` timeout and nothing was kept. On any site, a replay must stop at once naming the block and leave a local log, with evidence on failure.

## Scope

### In Scope
- Script-side detection on each page's main-frame document: status 403/429, or a body matching a signature table (F5, Cloudflare, Akamai, Imperva; one entry each). F5 may answer 200. The step fails at once naming reason, vendor and support/reference ID.
- Per replay, `recordings/<slug>/runs/<timestamp>/run.json`: steps (`describeStep` target, timing), outcome, warnings, navigations with status, failed or ≥400 requests (capped), block result. URLs lose query, fragment and credentials; no typed values.
- On failure: screenshot and HTML of each open page. Last 10 runs kept.
- TUI and CLI show the folder; SECURITY.md and README cover the plaintext evidence.

### Out of Scope
- Retries, identity rotation, challenge solving or any evasion.
- Subresource, XHR, iframe or recording-time detection; browsing runs in the UI; logs for pre-spawn failures or standalone scripts.

## Capabilities

### New Capabilities
- `replay-run-log`: folder, content, privacy, evidence, retention, surfacing.

### Modified Capabilities
- `script-generation`: detection, signatures, new markers, evidence written to `BROWSER_RECORDER_RUN_DIR`.
- `replay`: parses the markers; a block fails the step.
- `cli`, `tui`: show the run folder.
- `script-library`: `runs/` reserved, carried by rename and delete.

## Approach

- The child holds the browser: it detects, prints sanitized markers and writes evidence from Patchright events, response bodies and screenshots; no page-world code, no `Runtime.enable`, no new dependency.
- The parent folds markers into `ReplayProgress` and writes `run.json` atomically after exit, so a crash still leaves a log.
- New feature `src/replay-run-log/` wired by composition; `describe-step.ts` moves to the shared kernel.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/script-generation/`, `src/replay/` | Modified |
| `src/replay-run-log/` | New |
| `src/cli/`, `src/tui/`, `src/composition/`, docs | Modified |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| A flow reaching a 403 on purpose now fails | Low | Message and evidence explain it |
| Evidence capture runs page code | Med | Design: isolated world or CDP |

## Rollback Plan

Revert this change's commits before PR #22 merges; `recording.json` is untouched.

## Dependencies

- PR #22 already bumps to 0.3.0.

## Success Criteria

- [ ] Headless F5 (200), 403 and 429 fixtures fail within 2 s at that step with reason and ID, plus `run.json`, screenshot and HTML.
- [ ] A passing run writes `run.json` only; 11 runs leave 10.
- [ ] A secret fill value or query token reaches no log or output.
- [ ] Quality gate, coverage and build pass.

## Proposal question round

Assumptions (auto mode, not asked):
1. Any main-frame 403/429 is a block.
2. 10 runs; success keeps `run.json` only; cancel adds no evidence.
3. The support ID is shown and logged.
