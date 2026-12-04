# Proposal: review 2 TUI, docs and CI fixes (area D)

## Why

Self-review pass 2 of the certificate vault pull request found 2 warnings and
7 suggestions in the TUI, the top-level docs and CI, plus one wording warning
left by the pass-1 verification. This change fixes them without changing the
vault design.

## Scope

- Code (strict TDD): D2-1, D2-2, D2-3, D2-8, and the Node range message.
- Tests: D2-4, D2-5, D2-9.
- Docs: D2-6, and the Node range wording of README and CONTRIBUTING.
- CI: D2-7.

## Decisions

- One shared helper, `fitBodyToHeight`, drops blank spacer lines (last first)
  when a form body is taller than the frame. Import forms, the new recording
  form and the library `c` picker use it, so the focused field and the error
  stay visible at 40x10.
- The certificate picker line budgets a minimum label width before the status
  and the position get room; the status is then shortened (without its day
  count) before the label vanishes.
- Browser and Profile rows share the certificate rows' title width.
- `MINIMUM_NODE` becomes `MINIMUM_NODE_22`; the runtime error leads with the
  full supported range.

## Out of scope

`src/script-generation`, the human-input timing paragraphs of the README, and
the certificate vault, server trust, recording capture and replay features.
