# Apply progress: replay-run-log

Mode: Strict TDD. Store: hybrid. Single PR #22, one commit per phase.

## Notes and reconciliations

- 1.1: `script-prelude.ts` was 299 lines (limit 300), as the design says. The scroll runtime move (1.4) brought it to 195.
- 1.3: `reduceUrl` returns an empty string for text that is not a URL (the design is silent); safest, and the prelude must match.
- Goldens embed the prelude text, so 1.4 regenerated all five goldens; their behavior did not change.
- Flaky, pre-existing: `draws the same human delays twice for the same seed` can fail in a loaded parallel run and passes alone.

## TDD Cycle Evidence

| Task | Test file | Layer | Safety net | RED | GREEN | TRIANGULATE | REFACTOR |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 1.1 | n/a (measurement) | n/a | n/a | n/a | n/a | n/a | n/a |
| 1.2 | `tests/unit/shared/describe-step.test.ts` | Unit | 139/139 | single-char press failed (char leaked) | 141 pass | `Enter`, `ArrowDown` keep names | moved, imports fixed |
| 1.3 | `tests/unit/shared/reduce-url.test.ts` + `tests/support/url-reduction-cases.ts` | Unit | N/A (new) | module missing | 10 pass | 9 table cases + secrets test | clean |
| 1.4 | `tests/unit/script-generation/scroll-prelude.test.ts`, `script-prelude.test.ts`, `scroll-runtime.test.ts` (real headless) | Unit + Integration | 312/313 (1 flaky, passes alone) | `createScrolling` undefined | 315 pass, goldens regenerated | page-side failure still detaches; scroll then hover | code moved verbatim |

## Work Unit Evidence

| Unit | Focused command | Runtime harness | Rollback |
|------|-----------------|-----------------|----------|
| P1 | `pnpm vitest run tests/unit/shared tests/unit/script-generation tests/integration/script-generation` all green | `scroll-runtime.test.ts` headless Patchright, green | revert the phase 1 commit |
