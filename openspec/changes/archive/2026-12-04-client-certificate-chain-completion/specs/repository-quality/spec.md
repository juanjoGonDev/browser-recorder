# Delta for repository-quality

## MODIFIED Requirements

### Requirement: CI and automation

Workflows adapted from devbar (CI, CodeQL, Dependabot auto-merge/recreate, cache delete, required-QA auto-merge, release-impact label, version bump, auto-release), the Fastypest npm publication flow, and `dependabot.yml` MUST exist, preserve existing secret/PAT names, use protected npm Trusted Publishing through GitHub OIDC without a long-lived npm token, and produce no Electron artifacts.

The CI workflow MUST also satisfy CI gate parity:

- A `Quality` job MUST run on Linux exactly once per PR revision and MUST contain one named step per static gate: Typecheck, Authored source policy, ESLint, Prettier, knip, dependency-cruiser, Audit, Commitlint — commits.
- The `Test — linux`, `Test — macos` and `Test — win` matrix MUST run only dependency install, Chromium install, tests with coverage and build. It MUST NOT run any static gate.
- A separate `Package — clean npm install` job MUST run once on Linux using Node 22.19.0 (the minimum supported version), build and pack the package, inspect its contents, install globally from a fresh temporary prefix outside the checkout with lifecycle scripts enabled, and run the installed CLI's version command without opening a browser.
- The protected npm publish job MUST use Node 22.14.0 or later and npm CLI 11.5.1 or later, with `id-token: write` limited to that job and the `admin` environment. This job only publishes and does not run the package code, so it MAY stay below the supported minimum.
- After `release.yml` creates and verifies a stable GitHub Release, it MUST dispatch the existing `publish-npm.workflow.yml` through `workflow_dispatch` with the release tag and successful release run ID. The npm workflow MUST validate that source run and release, build and verify the immutable release-tag package, and publish through the existing OIDC trusted publisher without adding a long-lived token. Its `validate` job (`Validate package`), which builds the package, MUST use Node 22.19.0. Re-running publication for a version already on npm MUST be an idempotent no-op.
- `Quality`, the `Test` matrix and the package job MUST start in parallel (none `needs` another).
- The separate `pr-title` workflow (`Commitlint — PR title`) MUST always check the PR title with the repository commitlint config. The `Commitlint — commits` step in `Quality` MUST check the PR commits (`base..head`) only when the PR author is not a bot (author type `Bot`).
- A PR title edit MUST re-check only the title and MUST NOT re-run the OS matrix; the title check MUST run on every `edited` event, because a skipped run on the same head SHA could hide an earlier failure.
- The PR title MUST NOT be interpolated into shell; it MUST be passed through an environment variable.
- Existing `permissions` (`read-all` / `contents: read`), repository guard, draft guard, concurrency and pinned action SHAs MUST be preserved. Full-history checkout MUST be used only where the commit range is needed.
(Previously: the package job used Node 22.13.0 and the publish workflow's `validate` job had no stated Node version.)

#### Scenario: Secret and OIDC contract
- GIVEN the workflows
- WHEN secret references are listed
- THEN they include the original automation secrets and no npm publish token
- AND the real publish job uses OIDC from the protected `admin` environment

#### Scenario: Automatic npm publication
- GIVEN `release.yml` successfully creates and verifies a stable GitHub Release
- WHEN the release job dispatches `publish-npm.workflow.yml`
- THEN the npm workflow validates the successful release run and exact release tag
- AND it verifies and publishes the package from that tag using the existing OIDC trusted publisher
- AND an already published package version is skipped safely

#### Scenario: Release
- GIVEN a release workflow
- WHEN inspected
- THEN it creates a GitHub release with generated notes and no binaries

#### Scenario: Quality job layout
- GIVEN the parsed CI workflow YAML
- WHEN jobs are listed
- THEN a Linux `Quality` job, a `Test — <os>` matrix job with linux, macos and win entries, and a Linux `Package — clean npm install` job exist

#### Scenario: One named step per static gate
- GIVEN the `Quality` job steps
- WHEN step names are listed
- THEN Typecheck, Authored source policy, ESLint, Prettier, knip, dependency-cruiser, Audit and Commitlint — commits each appear as exactly one separate step

#### Scenario: No repeated static gate
- GIVEN the `Test` matrix job steps
- WHEN their `run` commands are inspected
- THEN none runs typecheck, lint, format:check, deadcode, deps:check, audit or commitlint, and the only gate-like steps are install, Chromium install, `pnpm test:coverage` and `pnpm build`

#### Scenario: Jobs run in parallel
- GIVEN the parsed CI workflow
- WHEN `needs` is read on `Quality` and on the test job
- THEN neither declares `needs` on the other

#### Scenario: Title always checked
- GIVEN a PR opened by a human or a bot
- WHEN the `pr-title` workflow runs
- THEN the PR title is passed to `commitlint` and an invalid title fails the check

#### Scenario: Commits checked for human authors only
- GIVEN the `Commitlint — commits` step and the `pr-title` workflow
- WHEN its conditions are inspected
- THEN the `base..head` commit lint is guarded so it runs only when the PR author type is not `Bot`, while the title lint has no such guard

#### Scenario: Dependabot PR
- GIVEN a Dependabot PR with a conventional title and long commit body lines
- WHEN CI runs
- THEN `Commitlint — commits` is skipped and `Commitlint — PR title` passes because the title is valid

#### Scenario: Title edit
- GIVEN a PR whose title was edited
- WHEN the `edited` event triggers workflows
- THEN only the title check runs, the `Test` matrix does not run, and the check turns green for a valid title

#### Scenario: Non-title edit
- GIVEN an `edited` event where the title did not change (for example body only)
- WHEN workflows are evaluated
- THEN the title check still runs and passes for a valid title, so no skipped run can hide an earlier failure on the same head SHA

#### Scenario: Title not interpolated
- GIVEN every `run` script in the workflows
- WHEN scanned for `${{ github.event.pull_request.title }}`
- THEN no occurrence exists inside a `run` script; the title is only read through an `env` entry

#### Scenario: Full history only where needed
- GIVEN the checkout steps
- WHEN `fetch-depth` is read
- THEN `0` appears only in the `Quality` job

#### Scenario: Guards and permissions preserved
- GIVEN the parsed workflows
- WHEN permissions, repository guard, draft guard, concurrency and action refs are inspected
- THEN permissions are `read-all` / `contents: read`, guards and concurrency remain, and every `uses` is pinned to a commit SHA

#### Scenario: Renamed checks break nothing
- GIVEN the `main` ruleset has no required status checks
- WHEN `CI — <os>` is replaced by `Quality` and `Test — <os>`
- THEN no merge is blocked; the owner MAY add `Quality` and `Test — <os>` as required checks after merge

#### Scenario: Any base branch and restart on push
- GIVEN `ci.yml` and `pr-title.workflow.yml`
- WHEN their `pull_request` triggers and concurrency are inspected
- THEN neither has a `branches` or `branches-ignore` filter, both include the `synchronize` type (the title workflow also `edited`), and each concurrency group is keyed per PR or branch with `cancel-in-progress: true`, so a new push cancels the stale run and starts a fresh one

#### Scenario: Version untouched
- GIVEN a release-neutral workflow-only change
- WHEN `package.json` is compared with the base revision
- THEN `version` is unchanged
- GIVEN the published package surface or consumer install behavior changes
- WHEN the release impact policy classifies the change
- THEN the package version receives a semantic bump before publication

#### Scenario: Package job at the minimum
- GIVEN `ci.yml`
- WHEN the `Package — clean npm install` job is read
- THEN its Node version is `22.19.0`

#### Scenario: Publish build job at the minimum
- GIVEN `publish-npm.workflow.yml`
- WHEN its `validate` job is read
- THEN its Node version is `22.19.0`

#### Scenario: Publish-only job unchanged
- GIVEN `publish-npm.workflow.yml`
- WHEN the protected publish job is read
- THEN its Node version is `22.14.0` and `id-token: write` is limited to that job

#### Scenario: No job below the supported minimum runs package code
- GIVEN every job in `ci.yml` and `publish-npm.workflow.yml` other than the protected publish job
- WHEN their Node versions are read
- THEN each is `22.19.0` or later, or the bare major `22` (the latest 22.x release)

## ADDED Requirements

### Requirement: Security documentation of server trust

`SECURITY.md` MUST state that, while a client certificate is in use, Node trusts its default store, the operating system store and the intermediates fetched through AIA and verified (CA certificate, currently valid, issuing the previous certificate by signature, ending at an already trusted issuer), and that server verification is never disabled.

#### Scenario: Paragraph present
- GIVEN `SECURITY.md`
- WHEN it is read
- THEN it names the default and system stores, the verified AIA intermediates and the guarantee that server verification is never disabled
