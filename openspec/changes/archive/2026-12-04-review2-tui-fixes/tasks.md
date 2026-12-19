# Tasks

- [x] D2-1 The certificate picker keeps a readable label when the status is "expiring soon".
- [x] D2-2 Import form errors stay fully visible at 40x10 and 80x10; fix the comment and test titles.
- [x] D2-3 New recording form and library `c` picker keep the focused field and the error visible at the minimum size.
- [x] D2-8 Align the Browser and Profile title column with the Certificate rows.
- [x] D2-4 Narrow library tests assert the `!`/`✓` marker and the `C` header.
- [x] D2-5 Workflow Node pins are checked with the product's own range check.
- [x] D2-9 Rename the outermost `describe` of two test files after the module.
- [x] D2-6 Docs mention the OpenSSL older than 3 skip of the relaunch.
- [x] D2-7 CI runs Node 24.5.0 on one job.
- [x] N1 README and CONTRIBUTING lead with the real Node range; runtime error states the range; rename `MINIMUM_NODE`.
- [x] D2-10 The new recording form at 40x10 with a certificate chosen shows the whole DEBUG refusal (shorter message, same instruction).

## Notes
- D2-5: asserted through the product's own `assertSupportedNode`; a bare major pin is read as its latest release.
- D2-7: the `package` job is now a two-leg matrix (22.19.0 and 24.5.0) on ubuntu; its check name gains the Node version, so a branch rule requiring the old name must be updated.
- D2-5 and D2-7 share `workflows.test.ts`, so they are one `ci:` commit.
- D2-4: the narrow marker tests passed on first run (the code was already right); they pin it so it cannot regress silently.
- D2-6: describes the final behaviour of the parallel runlog branch: with OpenSSL older than 3 the flag is never passed (no TUI restart; inspector and certificate replays run without it). Docs only; the code lives on that branch.
- N1: the runtime error leads with `^22.19.0 || >=24.5.0`; `MINIMUM_NODE` is now `MINIMUM_NODE_22`.
