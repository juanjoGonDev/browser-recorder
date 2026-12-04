# Tasks

- [x] 1. Plan: proposal, tasks and delta specs (this change)
- [x] 2. A1: rewrite the SECURITY.md "no network service" bullet, add the loopback SOCKS proxy limit, add the README note, extend the docs test (RED first)
- [x] 3. A5: document that the probe and issuer fetcher ignore `HTTPS_PROXY` in README and SECURITY.md (docs test RED first)
- [x] 4. A2: Node floor `^22.19.0 || >=24.5.0` in `MINIMUM_NODE` check, `engines`, README, CONTRIBUTING and tests (RED first)
- [x] 5. A3: reduce `data:`, `file:` and `blob:` URLs in `describeStep` (RED first)
- [x] 6. A4: per-page "acted since" in `classifyNavigation` and `session-timeline` (RED first)
- [x] 7. A6: rewrite or delete the two tautological tests
- [x] 8. Gate: `pnpm quality`, `pnpm test:coverage`, `pnpm build`

## Notes

- A6: the environment-dependent keystore test was deleted (it compared the
  predicate with its own re-implementation). Its intent, that CI never opts in
  to real tests, is now asserted against the workflow files in
  `tests/unit/repository/workflows.test.ts`. The hand-off shape test now uses
  `expectTypeOf` on the interface keys.
- A2 error message: the first sentence keeps the `needs Node.js 22.19.0 or
  newer; found X` form that composition tests (owned by another change) match;
  a second sentence names the 24.5.0 floor.
