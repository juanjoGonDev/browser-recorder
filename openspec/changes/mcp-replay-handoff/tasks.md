# Tasks

- [x] 1. Library clone: add a library-service clone operation; write a failing test that proves the source is unchanged and the clone gets a new identity while preserving workflow configuration; implement and refactor.
- [x] 2. Guarded repeats: add optional `retryWhen` to the repeat model/parser/schema/generator; test that false retry state fails before the body, while a true state permits the retry; implement and refactor.
- [x] 3. Replay runtime controls: add managed repeat budget, minimum retry interval, pause-on-match marker, and continue control; test generated runtime behavior with headless fakes/prelude harnesses before implementation.
- [x] 4. Replay observer: parse paused progress and expose continue; verify cancellation and completion still release the profile.
- [x] 5. MCP tools: add clone, managed-session start/status/continue/cancel tools, bounded argument parsing, permissions, redacted results, and server-shutdown cleanup; add handler/wiring tests first.
- [x] 6. MCP guide: document a safe guarded-loop recipe, 15-attempt ceiling, one-minute default interval and the fact that an unpublished rate limit cannot be certified; explain human date/time verification.
- [x] 7. Run focused tests after each task, then `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; fix formatting with `pnpm format`.
- [x] 8. Release-impact check reported `publish: true`; keep version `0.3.0` per the stack constraint, commit in one-line Conventional Commit(s), push the feature branch, and open one draft PR based on `fix/timing-tests`.
