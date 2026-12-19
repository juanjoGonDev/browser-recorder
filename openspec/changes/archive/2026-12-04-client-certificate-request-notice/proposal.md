# Proposal: Client certificate request notice

## Intent

A recording without a certificate that reaches a site requiring one simply fails, and the user does not learn which origin asked or what to do. The spike showed that Chromium reports it (`requestfailed`, `net::ERR_BAD_SSL_CLIENT_AUTH_CERT`), so the recorder can detect, store and explain it.

## Scope

### In Scope
- Detect failed requests in the whole recording context (pages, popups, any resource type) with `net::ERR_BAD_SSL_CLIENT_AUTH_CERT` or `net::ERR_SSL_CLIENT_AUTH_CERT_NEEDED`; keep the https origin.
- Distinct origins in first-seen order, at most 32, minus those the session's own certificate covers.
- Optional `certificateRequests: string[]` in `recording.json`, omitted when empty. `schemaVersion` stays 2; library rewrites keep the field.
- After a successful save, a TUI notice names the origins: import a certificate under Certificates, assign it with `c` in the Library.
- `c` prefill without an assignment: requested origins, then derived ones, de-duplicated, at most 32.

### Out of Scope
- Optional client authentication (only the net log shows it).
- OS-installed certificate choice, headed-mode OS dialogs, rejected-certificate diagnosis, replay hints.
- Changes to replay, generated scripts, the CLI or the vault format.

## Capabilities

### New Capabilities
None

### Modified Capabilities
- `recording-capture`: detect, collect and save certificate requests.
- `script-library`: optional `certificateRequests` field, parsed and preserved.
- `tui`: post-save notice; `c` prefill order.

## Approach

- Pure classifier in `recording-capture/domain`, built on `normalizeOrigin`.
- `patchright-browser-session.ts` listens to the context's `requestfailed` and emits a new `SessionSignal` kind. `RecordingRun` collects origins outside the timeline, drops the handoff origins and adds the field in `snapshot()`.
- `parse-recording.ts` reuses the assignment origin rules; `suggestedOrigins` puts requests before `deriveCertificateOrigins` through `mergeOrigins`.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/recording-capture/` (domain, `browser-launcher.ts`, `recording-session.ts`, `patchright-browser-session.ts`) | Modified |
| `src/shared/domain/recording.ts`, `src/script-library/domain/parse-recording.ts` | Modified |
| `src/composition/{certificate-app-services,recording-views}.ts` | Modified |
| `src/tui/` (`app-views`, `app-state`, `recording-flow`, library screen) | Modified |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Headed mode or Brave show an OS picker instead of failing | Med | Best-effort, documented; headless test against the mTLS fixture |
| Sites with optional authentication stay silent | High | Documented limit |
| Notice missed when a signal ends the process | Low | The field is saved; `c` still uses it |

## Rollback Plan

Revert this change's commits before PR #22 merges. The field is optional and the previous parser ignores it.

## Dependencies

None new.

## Success Criteria

- [x] A headless recording against a server that requires a client certificate saves its origin, and the TUI shows the notice.
- [x] Without requests, `recording.json` and `script.mjs` are byte-identical to today.
- [x] Origins covered by the launch certificate are not listed.

## Proposal question round

Assumptions for the owner to confirm (auto mode, not asked directly):
1. With an existing assignment, `c` starts with the stored origins; requested origins not already present are appended after them (design D1). Nothing is saved until the user confirms with Enter.
2. Requested origins are not merged into the assignment a certificate recording saves.
3. The field stays after a certificate is assigned.
4. Library rows show no marker for requests.
