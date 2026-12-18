# Proposal: Human-like input during replay

## Intent

Replays jump the pointer to element centres, set scroll positions instantly and, in recorded mode, fill fields without key events. They should point, scroll and type like a person, built in-house and importing only `patchright`.

## Scope

### In Scope
- **Pointer**: a seeded, eased Bezier path, scaled to distance, overshooting long moves, from the page's last point (first: a random visible point) to a random inner point of the target box (main-frame coordinates, iframes included); the same Patchright call acts there. For click, dblclick, hover, check, drag (approach, carry with the button held) and select-option (approach only).
- **Scroll**: pointer over the target, eased `mouse.wheel` bursts, then isolated-world `scrollTo` if short.
- **Typing**: a motion click into the field unless the previous step focused it; keys in both modes with skewed delays, bursts and pauses after spaces and punctuation; `fill` fallback kept.
- **Timing**: recorded mode moves before the step's offset and types, wheels or carries before the next one, compressing to a floor; below it, today's instant action runs. No step is delayed. Human mode adds duration.
- **Safety**: motion never fails a step; strictness and hover warnings unchanged; own stream seeded by `BROWSER_RECORDER_SEED`.

### Out of Scope
- Typos, corrections, decoy moves, fingerprint changes, any evasion.
- `press` steps, keyboard scrolling, an opt-out switch.

## Capabilities

### New Capabilities
- `human-input-simulation`: paths, wheel, rhythm, budgets, fallbacks, seeding.

### Modified Capabilities
- `script-generation`: event mapping, human timing (rhythm replaces uniform key delay), recorded fills type, hover moves first.

## Approach

- New pointer, wheel and typing preludes in `src/script-generation/domain/`; per-page pointer state in Node; the 299-line runtime in `script-prelude.ts` splits.
- Only `boundingBox`, `Input` events and the existing isolated world: no page-world code, no `Runtime.enable`.
- Builds on `replay-run-log` (applied first); no new markers.
- Replays regenerate scripts, so old recordings benefit.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/script-generation/domain/`, `tests/` | Modified, new |
| `README.md`, `SECURITY.md` | Modified |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Path opens hover menus over the target | Med | Inner points; strictness unchanged |
| Page wheel hits an inner scroller | Med | Design picks the point; `scrollTo` corrects |
| Key events trigger autocomplete | Med | As when recorded; `fill` fallback |

## Rollback Plan

Revert these commits before PR #22 merges; recordings are untouched.

## Dependencies

- `replay-run-log` first; no new package; 0.3.0 already bumped.

## Success Criteria

- [ ] Headless fixtures log curved multi-point `mousemove` paths before click, hover, drag and wheel.
- [ ] Wheel scrolls end at the recorded position, also on non-wheel boxes.
- [ ] Recorded fills send one key per character and end exact; secrets reach no output.
- [ ] Recorded steps stay within ±100 ms; the same seed gives the same input.
- [ ] Quality gate, coverage and build pass.

## Proposal question round

Assumptions (auto mode, for review):
1. No opt-out switch.
2. Recorded typing starts at the fill's offset, though capture stamps the last keystroke.
3. select-option never clicks (native popup).
