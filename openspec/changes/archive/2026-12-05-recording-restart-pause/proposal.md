# Proposal: Restart and pause while recording

## Intent

The recording screen only offers discard (`x`). When the page breaks (for example it crashes), the owner must discard and retype the whole setup in New recording, unlocking the vault again. The owner wants to restart from scratch, or pause and resume, with the same setup.

## Scope

### In Scope

| # | Behavior |
|---|----------|
| 1 | While paused, `r` starts over after a y/n confirm (while recording, the owner first pauses with `p`; `r` is not available then; keys: recording `p s x`, paused `p`=continue `r s x`): same slug, name, start URL, browser and in-memory certificate (no second unlock). The profile follows its mode: a managed profile reuses its persistent directory (it is not reset), a copy of a real profile is copied again, and an ephemeral profile starts empty. Timeline, pending dialog, certificate requests and their save tracker reset; the draft is overwritten at once with an empty snapshot; the screen stays, its clock restarts. |
| 2 | Restart failure (locked profile, timeout, missing browser): old browser already closed; error on screen; retry `r` (no confirm) or discard `x`. No automatic retry. |
| 3 | `p` toggles pause (PAUSED banner). Node-side gate: no events; page and navigation state still tracked; clock stops (t0 shifts on resume; `durationMs` frozen while paused, also on stop or close). |
| 4 | Resume reconciles per page: URL changed -> `goto`; tab opened -> `page-opened`; tab closed -> `page-closed`. `schemaVersion` stays 2. |
| 5 | Hovers traced before the resume are dropped. Dialogs while paused stay answerable, unrecorded. |
| 6 | A crashed page shows a message suggesting to pause and start over, or to stop and save. |
| 7 | `s` and `x` unchanged; hints, README and specs updated. |

### Out of Scope

- Hang detection, pausing replay, editing recorded steps.

## Capabilities

### New Capabilities

None

### Modified Capabilities

- `recording-capture`: restart, pause/resume (gate, reconcile, hover drop, dialogs), crash notice; "Monotonic offsets" excludes paused time.
- `tui`: recording keys, restart confirm and error, PAUSED banner, crash message.

Must hold unchanged: `server-trust` (CA restored once at run end), `certificate-vault`, `browser-profiles`.

## Approach

- Restart: `RecordingRun.restart()` through a relaunch port in `src/composition/` (close, release old plan, plan anew, start) with a mutable plan holder; trust restore and final release once at run end.
- Pause: gate in the session timeline; reconcile from tracked page state.
- Crash: the adapter emits a new signal on Patchright page `crash`.
- Versioning: branch is 0.3.0 (PR #22), latest tag `v0.2.0`; that unreleased minor bump covers this feature, so no bump.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/recording-capture/{application,adapters}` | Modified (run, timeline, port, crash signal) |
| `src/composition/recording-{launch,views}.ts` | Modified (relaunch port, plan holder) |
| `src/tui/{domain,application,render}` | Modified (keys, state, screen) |
| `README.md`, `openspec/specs/{recording-capture,tui}` | Modified |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Profile copy or trusted CA leaks across restarts | Med | Release per restart, restore once; composition tests |
| Paused time leaks into offsets | Med | Fake-clock tests |
| 0.3.0 released before merge | Low | Bump minor then |

## Rollback Plan

Revert the commit group. No schema or storage change.

## Dependencies

- PR #22 (`feat/certificate-vault`), the base branch.

## Success Criteria

- [ ] Pause, `r`, `y` relaunches with the same setup, an empty draft and no second unlock.
- [ ] A 30 s pause adds no events and no 30 s gap.
- [ ] Navigating while paused adds one `goto` on resume.
- [ ] A page crash shows the pause-and-start-over hint.
- [ ] `pnpm quality`, `pnpm test:coverage`, `pnpm build` pass.
