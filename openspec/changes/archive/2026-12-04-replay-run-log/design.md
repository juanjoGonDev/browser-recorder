# Design: Replay run log and site-block detection

## Technical Approach

The child (generated script) holds the browser, so it detects blocks, prints
sanitized markers and writes evidence files. The parent folds the markers into
`ReplayProgress` and, after the child exits, writes `run.json` atomically. A new
feature `src/replay-run-log/` owns folder names, the v1 schema, redaction and
retention; `src/composition/launch-replay.ts` (the one path TUI and CLI share)
wires it. No new dependency, no page-world code, no `Runtime`/`Console` enable,
no retries or evasion.

## Patchright evidence (patchright-core 1.63.0, `lib/coreBundle.js`)

| API | Source | Verdict |
|---|---|---|
| `page.content()` | `Frame._content` (~l.18715) evaluates `outerHTML` in `utilityContext()`, an isolated world from `Page.createIsolatedWorld` (`Frame._context`, ~l.18318) | Not the main world, no `Runtime.enable`, but runs JS and throws while navigating: rejected |
| `page.screenshot()` | `Screenshotter.screenshotPage` (~l.20920) → `_preparePageForScreenshot` (~l.20989) runs `inPagePrepareForScreenshots` (~l.20730) in every frame's utility world and awaits `document.fonts.ready`; default `caret: 'hide'` sets inline `caret-color` on every input, a mutation page observers see | Rejected |
| `CRPage.takeScreenshot` (~l.39500) | Plain `Page.captureScreenshot` | Called directly |
| `response.body()` | `Response.internalBody` (~l.13922) waits for loading to finish, throws on 3xx; `InterceptableRequest.createResponseBodyCallback` (~l.38291) sends `Network.getResponseBody`; refetches only GET font/image/manifest/media/script/stylesheet/texttrack or prefetch, never a document; an empty POST body returns empty | Works for main-frame documents, GET and POST results; never a second request |

Evidence therefore uses a CDP session per page (`context.newCDPSession(page)`):
`Page.captureScreenshot {format:'png'}` (viewport) and `DOM.getDocument {depth:0}`
+ `DOM.getOuterHTML {nodeId: root.nodeId}`, detached in `finally`: no
JavaScript, no DOM mutation.

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| Block rule | Main-frame document response (`isNavigationRequest()`, `frame().parentFrame() === null`, any tab) with status 403/429, or a signature match at any status | Subresource/iframe checks | Accepted assumptions; F5 answers 200 |
| Body read | Skip 3xx; only HTML/text or absent content-type, `content-length` absent or ≤ 1 MiB; `body()` raced against 3 s; scan the first 64 KiB, case-insensitive | Whole-body scan | One `Network.getResponseBody` per document, none per subresource; a failed read leaves the status rule |
| Signature table | `script-generation/domain/block-signatures.ts`: rows `{ vendor, markers (all required), idPattern (group 1) }`, rendered into the prelude with `jsString`; generic matcher in `block-prelude.ts` | Per-vendor JS | OCP: a vendor is one row; unit-tested through the loaded prelude |
| Rows | F5 `The requested URL was rejected` + `support ID`; Cloudflare `Sorry, you have been blocked` + `Ray ID`; Akamai `Access Denied` + `Reference #`; Imperva `Incapsula incident ID`. IDs: digits; 16 hex; dotted hex; digit groups with `-` | Cloudflare `Ray ID` alone | 52x origin errors carry a Ray ID too; a 403 challenge is caught by status. Fixed ID charsets keep page text out |
| Abort at once | The detector calls `rt.fail(blockError)`: memoized (first failure wins), prints `::block` and `::error` at once, rejects a shared `failure` deferred, captures evidence, then `close()`. `at`, `waitForNavigation` (30 s), `settle`, `nextPage`, `filesSet` race `failure`; `at` and `settle` also await pending document checks; an in-flight Patchright action rejects on `close()`. Generated catch: `await rt.fail(error)` (same promise) | `rt.step()` wrapper per step | The block shows the moment it is known; no action runs on a block page; evidence precedes `close()` on every path |
| Runtime wiring | `createRuntime(context, { close })`; `fail` is a no-op after `done()` or an abort | Reuse `onAbort` handler | Explicit dependency; cancelled runs add no evidence |
| Markers | `::nav`, `::request`, `::block`, `::evidence` + one JSON object; URLs reduced in the child | Space-separated fields | JSON keeps page text on one line; parent validates every field |
| URL reduction | http(s) → `origin + pathname`; `about:` kept; other schemes → protocol only. Prelude JS and `shared/domain/reduce-url.ts` share one case table; the parent re-applies it | Keep data:/blob: | No query, fragment, credentials or inline payload |
| Folds | `src/replay/domain/` decoders and folds into `ReplayProgress`; `block` and `errorMessage` first-wins; caps 200 navigations, 100 requests (+ dropped counts) | In replay-run-log | Replay owns the protocol |
| run.json writer | Parent after exit, `atomicWriteFile` injected by composition into the run-log adapter | Child writes it | A crashed child still gets a log; no cross-feature import |
| Folder | `recordings/<slug>/runs/<yyyy-mm-ddThh-mm-ss-mmmZ>/` (UTC), reserved with non-recursive `mkdir`, `-2`…`-9` on EEXIST, default modes like `recordings/`; `runs/` created non-recursively so a vanished recording is never recreated | Local time; 0700 | Sortable, Windows-safe, consistent tree |
| Retention | After run.json: names matching the pattern, sorted, all but the newest 10 removed | mtime | Deterministic; unknown entries untouched |
| Child files | Only `page-<tab>.png`/`.html`, flag `wx`, into `BROWSER_RECORDER_RUN_DIR` when absolute, an existing directory and not a symlink; ≤ 8 tabs, 3 s per CDP call, HTML ≤ 2 MiB (`isHtmlTruncated`) | Any path | Missing/invalid: detection still works, nothing written (standalone `node script.mjs`). Known window: the `lstat` check runs once when the script starts, not at capture time, so a folder swapped for a link in between would be followed; the folder is created by the parent in a library the user owns, so the window is local and small |
| Env var | Parent always sets it after `launchEnv` (empty without a folder) | Unset | Never inherited from the shell |
| Pre-spawn | Folder reserved right before `startReplay`; earlier failures leave nothing | — | Scope |
| Arming | `rt.at` arms the navigation wait after `detection.idle()`: a page-initiated hop that commits while a body read is pending counts as before the action. Harmless for passive steps (they never arm) | Arm before `idle()` | The block check must finish before an action runs |
| Rename race | Composition forwards only `running` snapshots; the final one arrives via `finished` after run.json | Library lock | Verified: `tui/domain/keymap.ts` gives a running replay screen only `c`/`escape` → cancel, so rename/delete cannot overlap the write; `move`/`remove` rename/rm the whole slug folder, carrying `runs/` |
| Redaction | run.json free text (error first line, warnings, stderr tail): recorded fill/prompt values ≥ 4 chars → `[redacted]` | Trust messages | Defense in depth for "no typed values" |
| describeStep | Pure move `src/cli/domain/describe-step.ts` → `src/shared/domain/` | Duplicate | run.json and CLI describe steps alike |
| Prelude size | Scroll runtime moves into `scroll-prelude.ts` (`createScrolling`); new `block-prelude.ts`, `evidence-prelude.ts`, `failure-prelude.ts` | Grow `script-prelude.ts` | It has 299 lines (limit 300) |

## Data Flow

    child  context 'response' ─→ document watch ─→ ::nav
              main-frame doc: status | body signature
              └─ block ─→ rt.fail(BlockError) ─→ ::block, ::error i "…"
                    ├─ failure deferred ─→ pending rt waits reject
                    ├─ CDP capture ─→ $RUN_DIR/page-N.{png,html} ─→ ::evidence
                    └─ close() ─→ in-flight action rejects ─→ catch: await rt.fail
           'requestfailed' | status ≥ 400 ─→ ::request
    parent stdout ─→ parseProgressLine ─→ ReplayProgress
           exit ─→ buildRunLog ─→ atomic run.json ─→ prune to 10
                ─→ final view + runDirectory ─→ TUI / CLI "Run log: <dir>"

## Interfaces / Contracts

```
::nav {"step":1,"tab":1,"status":200,"method":"POST","url":"https://h/login","ms":812}
::request {"step":1,"tab":1,"status":404,"failure":null,"type":"script","method":"GET","url":"https://h/a.js","ms":830}
::block {"step":1,"tab":1,"reason":"signature","status":200,"vendor":"F5","supportId":"1234567890123","url":"https://h/login","ms":845}
::evidence {"tab":1,"screenshot":"page-1.png","html":"page-1.html","isHtmlTruncated":false}
::error 1 "Blocked by F5 at https://h/login (HTTP 200, support ID 1234567890123)"
```

Invalid payloads parse as `log`; URLs ≤ 2048 chars; evidence names
`^page-\d{1,3}\.(png|html)$`.

```ts
interface RunLogV1 {
  version: 1; recording: { slug; name }; browser: { id; profileMode };
  timing: 'recorded' | 'human'; startedAt: string; durationMs: number;
  outcome: 'succeeded' | 'failed' | 'cancelled'; exitCode: number | null;
  error: { step: number | null; message: string } | null;
  block: { step; tab; reason: 'status' | 'signature'; status; vendor: string | null; supportId: string | null; url } | null;
  steps: { index; kind; target; status: 'passed' | 'failed' | 'interrupted' | 'not-run'; startedAtMs; driftMs }[];
  warnings: string[];
  navigations: { entries: { step; tab; status; method; url; atMs }[]; droppedCount: number };
  requests: { entries: { step; tab; status: number | null; failure: string | null; resourceType; method; url; atMs }[]; droppedCount: number };
  evidence: { tab; screenshot: string | null; html: string | null; isHtmlTruncated: boolean }[];
  stderrTail: string[];
}
// application: reserveRun(slug) → RunFolder; recordRun(folder, input) → run.json + prune
// port RunLogStore: makeRunsDirectory, makeFolder (false on EEXIST), writeRunJson (never mkdirs), listFolders, removeFolder
```

## File Changes

| File | Action | Description |
|---|---|---|
| `src/script-generation/domain/{block-signatures,block-prelude,evidence-prelude,failure-prelude}.ts` | Create | Table + render, document watch, CDP capture, idempotent fail |
| `src/script-generation/domain/{script-prelude,scroll-prelude,generate-script}.ts`, goldens | Modify | Wiring, scroll move, `createRuntime(context, { close })`, `await rt.fail(error)` |
| `src/replay/domain/{run-markers,run-observations}.ts` | Create | Decoders; folds with caps |
| `src/replay/domain/{parse-progress-line,replay-progress}.ts`, `application/replay-runner.ts` | Modify | New kinds; fields; `runDirectory` → env |
| `src/replay-run-log/domain/{run-log,build-run-log,run-folder-name,redact-values}.ts` | Create | Schema, pure builder, names/retention, redaction |
| `src/replay-run-log/application/{ports/run-log-store,run-log-service}.ts`, `adapters/node-run-log-store.ts` | Create | Use cases; fs adapter |
| `src/shared/domain/reduce-url.ts`; `describe-step.ts` (moved) | Create/Move | Shared kernel |
| `src/script-library/` repository port, adapter, `library-service.ts` | Modify | `runsPath(slug)` |
| `src/composition/run-log-wiring.ts`; `launch-replay`, `create-production-services`, `create-replay-command-services`, `create-app-services`, `replay-views` | Create/Modify | Reserve, env, decorate, map progress → input, warning on write failure |
| `src/cli/` (`RunView.runDirectory`, `formatRunLog`, `run-replay-command`) | Modify | Print the folder |
| `src/tui/` (`ReplayView.runDirectory`, `replay-screen`, `replay-flow`) | Modify | Show the folder |
| `README.md`, `SECURITY.md`, `AGENTS.md` | Modify | Storage, run log, block help, plaintext evidence, CDP-only capture, feature list |
| `tests/support/{block-site,load-block-prelude,url-reduction-cases}.ts` | Create | Loopback server (F5-like 200, 403, 429, POST → F5, vendor bodies, MutationObserver page), loaders |

## Testing Strategy

| Layer | Files | What |
|---|---|---|
| Unit | `tests/unit/script-generation/{block-signatures,block-prelude,failure-prelude,evidence-prelude,generate-script}.test.ts` | Rows and IDs, Cloudflare 522 not a block; main-frame and body gates; first failure wins, `::block` before `::error`, evidence before `close`, waits reject at once, abort/done → no evidence; only the three CDP methods, detach, HTML cap, bad env var → no writes |
| Unit | `tests/unit/shared/{reduce-url,describe-step}.test.ts` | Case table, also run against the prelude |
| Unit | `tests/unit/replay/{parse-progress-line,replay-progress,replay-runner}.test.ts` | Markers, invalid JSON → log, caps, first-wins, env always set |
| Unit | `tests/unit/replay-run-log/{build-run-log,run-folder-name,redact-values,run-log-service}.test.ts` | Schema, step statuses, names, 11 → 10, write failure |
| Unit | `tests/unit/cli/{format-result,run-replay-command}.test.ts`, `tests/unit/tui/replay-screen.test.ts` | Run folder line |
| Integration | `tests/integration/replay-run-log/node-run-log-store.test.ts`, `script-library/file-system-recording-repository.test.ts`, `composition/run-log-wiring.test.ts` | Collision, atomic write, vanished folder not recreated; move/remove carry `runs/`; final snapshot after run.json, no folder on pre-spawn failure |
| Integration | `tests/integration/script-generation/{evidence-capture,block-detection}.test.ts` | Real headless Patchright with `traceSessions`: no `Runtime.*`/`Console.*`, no page mutation; generated scripts vs `block-site`: F5 200, 403, 429, POST, `::error` within 2 s of the step marker, files in the run dir; normal and 404 pages pass; no env var → `::block`, exit 1, nothing written |
| E2E | `tests/e2e/cli-replay-run-log.test.ts` | `node dist/main.js replay` (temp package root): block → exit 1, message, `Run log:`, run.json + png + html; pass → run.json only; 11 → 10; secret fill and query token absent from `runs/` and output |

All headless with loopback fixtures only.

## Threat Matrix

| Boundary | Applicability |
|---|---|
| Documentation-like paths | N/A: no file classification |
| Git repository selection | N/A: no Git |
| Commit state | N/A: no Git |
| Push state | N/A: no Git |
| PR commands | N/A: no PR automation |

The existing child boundary grows: one path via the environment (always set),
fixed `wx` basenames in a validated directory, and field-validated JSON markers,
so page text cannot forge markers or reach the terminal unsanitized (tests above).

## Migration / Rollout

No migration: scripts regenerate before every replay; `recording.json` is
untouched. No version bump beyond PR #22's unreleased 0.3.0.

## Open Questions

- [ ] `DOM.getOuterHTML` on the document node should include the doctype; `evidence-capture.test.ts` pins it (fallback: the `<html>` element).
- [ ] Headed background tabs may not paint for `Page.captureScreenshot`; the 3 s bound leaves that tab with HTML only.

## Replay failure rows (TUI)

The replay screen shows the failure in at most 3 rows. `failure-lines.ts` keeps only the first line of the message (engine errors such as Patchright continue with a long call log), shortens every URL over 40 cells with an ellipsis, wraps to the width and ends the last row with an ellipsis when it cut. Why not change the block message instead: `describeBlock` lives in the generated script prelude, so putting the support ID before the URL would change five goldens, the run log message and the specs for one display problem. Shortening in the TUI keeps the vendor and the support ID whole at 80 columns for any URL, and the run log still holds the full reduced URL.
