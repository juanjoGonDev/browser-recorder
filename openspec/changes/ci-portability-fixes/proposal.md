# Proposal: ci-portability-fixes

The pull request of the certificate vault passes on Linux but fails on macOS
and Windows at heads 194aa6c and 2f7e398. Every failing test was added after
the last green head (a807156), so none of them had run on those runners
before. Review pass 5 also left three small findings.

## Scope

Phase 1, CI portability (each cause is proven with a trace or a local
reproduction that simulates the platform difference before it is fixed):

- F1 (Windows): `certificate-vault-wiring` declares `platform: 'linux'` but
  reads a real host file; a Windows scratch path is full of backslashes, which
  the POSIX typed-path rule reads as shell escapes.
- F2 (Windows, flaky): the spawner test removes its folder right after it
  kills a grandchild whose current folder it is; Windows terminates a process
  asynchronously and refuses to remove the current folder of a live one.
- F3 and F4 (Windows): recorded wheel scrolls in short windows send no tick.
- F5 (macOS): the next marker after a plain drag lands more than 100 ms late
  when the drop zone is removed, and also when it is kept.
- F6 (macOS): a recorded wheel that brings a list to its position, after which
  the page removes the list, fails with a `dispatchEvent` timeout.
- F7 (macOS): a block while typing in human mode sees no typed key.

Phase 2, review pass 5:

- A5-1: the certificate inspector of `server-trust` accepts anything that
  starts with one certificate (trailing bytes, a second DER, two PEM blocks).
- A5-2: a wildcard origin (`https://*.corp.test`) is accepted as a
  certificate assignment, but Patchright never matches it.
- A5-3: the AIA test server binds a fixed port that collides across parallel
  checkouts. The committed leaf names that port, so the bind waits for it and
  then fails with a message that names the cause.

## Approach

- Strict TDD: RED reproduces the CI failure locally (an injected platform, a
  slow read, a starved CPU or an injected delay), then GREEN fixes the product
  when the product is wrong, or the test when the test is wrong.
- A test bound is only changed when it is not the bound the spec sets; the
  ±100 ms recorded-mode tolerance stays.
- Delta specs only where behaviour or spec text changes.

## Out of scope

- Killing the process tree of a replay on a forced stop: the forced kill
  signals the direct child on every platform, as the replay spec requires.

## Rollback

Each finding is its own commit; reverting one restores the previous behaviour
of that finding only.
