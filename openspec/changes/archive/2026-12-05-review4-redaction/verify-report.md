```yaml
schema: gentle-ai.verify-result/v1
evidence_revision: sha256:3abfd142b9986fbca9ec0606b974d6bf250d7267b0a637f0a28f93e80783372c
verdict: pass
blockers: 0
critical_findings: 0
requirements: 6/6
scenarios: 39/39
test_command: BROWSER_RECORDER_SCRATCH_SWEPT=1 BROWSER_RECORDER_HEADLESS=1 pnpm vitest run tests/unit/replay-run-log/ tests/integration/replay-run-log/
test_exit_code: 0
test_output_hash: sha256:19ef39f4a290a093c77ee1eea60074a73736d32ebf2006eb957d99f4ae214b14
build_command: pnpm build (deferred to CI by owner instruction; not run)
build_exit_code: 125
build_output_hash: sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
```

# Verify report: review4-redaction, round 3

I verified head 6b415e5 (`chore: merge work in progress from fix/review4-tui-r4`). The round-3 change commits are 04616b4,
62a17f0, 638f381, cffd202, a79c0e4, 1cf4197, f75d802, 64052b7, 9bc3a87, febccfb, 84eaa14, 6597499, 4f0f738, 941a402,
8a1b201 and 539b6d3.

How the checks ran:
- **Source.** Everything ran against a `git archive` export at
  `/private/tmp/claude-501/s/800133669248/scratchpad/vr4red3/src/`, with dependencies installed offline.
- **Probes.** My probes import the production modules with `node --experimental-strip-types`. They are in
  `/private/tmp/claude-501/s/800133669248/scratchpad/vr4red3/probes/`, and their oracle (`oracle.ts`) uses no
  production code.
- **Mutations.** They ran on a separate copy at `/private/tmp/claude-501/s/800133669248/scratchpad/vr4red3/mut/`.
- **Nothing written to the repo.** Nothing was written, committed or changed in any checkout.
- **Later commits.** The worktree has since moved to 1e1ec95. Those commits only touch `openspec/changes/review4-tui-fixes/`.
- **Envelope fields.** `evidence_revision` is the SHA-256 of the head id, both test logs, every fuzz output and the
  scoped ESLint log. `build_exit_code: 125` means the build was not run: it is deferred to CI by the owner's
  instruction, and the hash is the hash of empty output.
- **Validator.** `gentle-ai sdd-verify-validate` is not available in gentle-ai 3.7.0. `help` lists the description but
  the command is unknown, so this report was not admitted by the validator.

## Verdict: PASS WITH WARNINGS (0 CRITICAL, 9 WARNING, 7 SUGGESTION)

The per-piece URL rule works as designed:
- My independent fuzzers ran 83,039 URL flows and 200,000 free texts. I found no typed value and no URL credential,
  query or fragment kept in any URL field.
- Every round-1 and round-2 finding is closed or accepted in the design. That includes shapes A to E, the page tag,
  the full-case echoes, the partial IDN label and the leading backslash.

What remains:
- **Performance.** Two redaction paths are quadratic. One of them makes a log far under the budget take minutes
  (W1, a MUST of the ADDED requirement).
- **Narrow leaks.** These sit outside the spec's canonical form and variant list (W3 to W5).
- **Spec gaps.** Free text and nested-URL detection miss some URL forms (W6, W7).
- **Degraded log.** It keeps a step's page tag (W8).
- **Documentation.** It claims more than the code delivers (W9).

The leaks need contrived values or uncommon page behavior. Following the owner's severity rule and the round-2
precedent for leaks outside the spec's definitions, I rated them WARNING. I recommend fixing W1 and W2 before archive
(both are small changes) and correcting the documentation claims (W9).

## Tasks
All 35 tasks are checked: R4-3, R4-A to R4-J, R4-K to R4-V, and the 12 round-3 tasks R4-W to R4-AH.
- **Code matches the tasks.** The four deleted modules are gone: `value-forms.ts`, `reduce-url-span.ts`,
  `reduce-nested-url.ts` and `url-regions.ts`. `fold-case.ts` was replaced by `canonical-text.ts`. The new modules
  exist and are tested: `canonical-text`, `decode-url-piece`, `gram-index`, `url-pieces` and `redact-url`.
- **Engram matches the files.** Engram `sdd/review4-redaction/apply-progress` (#1831) matches `apply-progress.md`.
- **Accuracy gaps.** R4-AB and R4-AG claim measured timings, and W1 and W2 contradict them.

## Gates
- **Deferred to CI.** `pnpm quality`, `pnpm test:coverage`, the full `pnpm test` and `pnpm build` were not run, by the
  owner's instruction.
- **Run-log tests.** The test command above exited 0: 21 files and 346 tests passed in 2.2 s.
- **Related tests.** These cover the touched `describe-step`, the marker decoder, the wiring and the CLI signals:
  `tests/unit/replay/run-markers.test.ts`, `tests/unit/shared/describe-step.test.ts`,
  `tests/integration/composition/run-log-wiring.test.ts`, `tests/unit/cli/{exit-code,process-interrupt-signals,run-replay-command}.test.ts`
  and `tests/integration/cli/hangup-cli.test.ts`. They exited 0: 7 files and 100 tests passed. The log is
  `related-tests.log`, sha256:01c10430b0500bd5f028e22fa19fb58c18a4fceac6589cf16a1c4b592566325c.
- **Scoped ESLint.** It ran on the 12 touched source files, every run-log test, the long-paste test and its child.
  Exit 0 and no findings. This checks function size (40 lines), file size (300 lines, blanks and comments skipped),
  naming of booleans and files, and the absence of `console`.

## Fuzz volumes (independent generators, oracle without production code)
**Oracle.** Each value is drawn from a secret alphabet: `QVZJKYW` plus wide and odd-case characters, for example
`é ß ẞ ſ ς K 中 𝒳 𐐀 Ω ñ Ж İ ﬀ ǅ µ`. Templates hold none of those characters. A leak is a window of 4 code points of
the value, in any of these forms:
- as typed, trimmed or percent-decoded;
- NFKC with full case folding (`toLowerCase().toUpperCase().toLowerCase()`, dot above dropped, `\` read as `/`);
- found in the output as written, percent-decoded, or with punycode labels decoded by `node:url`.

URL parts carry tokens (`ruxmo:pasd@`, `?tomr=`, `#frahn`) that must never survive.

| Generator | Seeds | Cases | Result |
| --- | --- | --- | --- |
| `fuzz-url.ts`: the value is echoed raw, upper, lower, NFD, NFKC, `encodeURIComponent`, `encodeURI`, lower-case hex or trimmed. It is placed in a whole or partial path segment, at the path end, in a whole or partial host label, in a schemeless address (with `:443`), in userinfo, query or fragment, in a relative URL, a typed URL, backslashes or dot segments. The browser `href` goes to the `goto` (page1 or page2), and the script-reduced URL goes to the navigation, request and block. Error, warning and stderr text hold the `href` with wrapper punctuation | 1-5 | 83,039 | **URL fields: 0 leaks, 0 token survivals.** Free text: 12 cases (36 field flags), all one class: a value shaped `x:…` that a relative URL parses as an opaque-path URL, so free text has no `scheme://` span, and the echo is case-changed or normalized before percent-encoding (W6) |
| `fuzz-free.ts`: whole or cut values, echoed raw, upper, lower, NFD or encoded. They sit inside host labels and path segments, before the scheme, after the span end, in nested paths, between quotes, brackets and astral characters, across `https`, `HTTPS`, `about`, `ftp`, `ws`, `blob:https` and `view-source:https` | 1-4 | 100,000 | 21 URL-run flags, all from a `<` or `>` inside the value, which ends a span by spec. 2 whole flags, both marker adjacency (value ends in `[`, output `…[url]`). The token flags are the same `<`/`>` class |
| `fuzz-free2.ts`: the same generator without `<` and `>` | 11-14 | 100,000 | **0 URL-run leaks, 0 token survivals.** 1 whole flag: marker adjacency (`9.2-[` against `9.2-[url]`) |
| `fuzz-ignorable.ts`: a default-ignorable code point or an ideographic full stop every 1-3 characters, in a host label | 7 | 6,000 | 2,000/2,000 and 2,000/2,000 leak the whole visible value; the control with a 4-character run gives 0/2,000 (W3) |
| `host-map.ts`: every code point in a host label, the shown form against the canonical form | all | 145,787 parsed | exactly 270 code points removed and 2 mapped to `.`; no other difference |
| `fuzz-degraded.ts`: degraded logs (budget 10) with the value in every field and on page1, page2 or page3 | 99 | 5,000 | 0 leaks (the page-tag case is W8) |
| `p6.ts`: values cut from `[page2] https://qvzj.test/kyw` across the tag and URL seam, as typed, with a prefix or suffix, or upper case | fixed | 292 | 0 |

The `p7.ts` re-run of the round-2 shapes A to E is blanked in every field:
- `nW22eemW3W ` becomes `https://shop.test/u/[redacted]`.
- `QVZJ.test:443/KYQV` becomes `https://[redacted].[redacted]/[redacted]`.
- The typed URL with `:443` and `@` becomes `[url]`.
- `1Qem2mñnaQ` becomes `https://[redacted].test/p`.
- `\!ZQ` becomes `…/p//[redacted]`.
- `Ω-"V,WW` becomes `https://[redacted].shop.test/p`.

So are the length-changing echoes: `STRASSE-ADMIN1`, `WEISS-KENNWORT`, `i̇nci-secret`, `İNCİ-SECRET` and `Μ-SENSOR`.

## Findings

### CRITICAL
None.

### WARNING

**W1. A long combining sequence makes redaction quadratic; the work budget no longer bounds time.**
`src/replay-run-log/domain/canonical-text.ts:78-85` (`chunkEnd`) groups a character with all the combining marks that
follow it. `:103-107` and `:56-62` then run `fold(text.slice(index, end))`, which calls `normalize('NFKC')` on the
whole chunk. ICU reorders marks with alternating combining classes in quadratic time:
- 64,000 marks normalize in 1.1 s;
- 16,000 marks normalize in 81 ms.

The work bound (`canonicalLengthOf`) counts one unit per mark.

Repro with `perf-marks2.ts` and `perf-marks3.ts`, through `buildRunLog`, at load average 3 to 5:

| Input | Work, as a share of the 4,000,000 budget | Build time |
| --- | --- | --- |
| error message `x a` + `̖́` x 96,000 (192,000 marks) | 384,086 (9.6%) | 16.8 s |
| error message with 128,000 marks | 6.4% | 7.5 s |
| one fill of `a` + 64,000 alternating marks | 12.8% | 1.9 s |

The quadratic growth means 2,000,000 marks, still under the budget, would take about 30 minutes (extrapolated, not
run).

`buildRunLog` is synchronous. The 8 s deadline in `exit-after-saving.ts` is a `setTimeout`, so it cannot fire until
the build returns: a SIGTERM exit is blocked for the whole build.

Expected:
- the spec (`specs/replay-run-log/spec.md:183`): "Building the run log MUST finish well inside the save deadline";
- the design (`design.md:180-182`) and the README: "0.1 to 0.25 s".

Possible sources are a pasted value and recorded locator text, such as an accessible name the page chose; both reach
`describeStep`.

The degraded path stays linear: 3,000,000 marks degrade in 16 ms. Nothing unredacted is written.

Fix direction:
- split a chunk after a fixed number of marks, as the UAX #15 stream-safe format does after 30 non-starters;
- or count each chunk's squared length in `canonicalLengthOf` and `textWork`.

**W2. The punycode decoder is quadratic per label.** `src/replay-run-log/domain/decode-url-piece.ts:32`: `digitOf` runs
`text.toLowerCase()` on the whole encoded label for every digit.

Repro with `perf-puny.ts`: 242 `goto` steps to a 4,094-character URL whose single host label is the punycode of
distinct CJK code points. Work is 99.9% of the budget.
- The build takes 2.08 to 2.23 s.
- One `cleanLogUrl` call takes 9.4 ms, against 0.9 ms for a URL of the same length that is mostly ASCII.
- Raw IDN labels (`perf-idn.ts`) give 49 URL fields of 4,011 characters, built in 5.3 s.

Expected: the documented 0.1 to 0.25 s (`README.md:548`, `design.md:182`, and the "fifth of a second" at
`redaction-budget.ts:7`). Under load and after a 5 s replay stop, 2 s or more threatens the 8 s deadline.

Fix: lower-case the label once in `decodePunycode`.

**W3. The canonical form does not model the host normalization a browser applies.** A URL parser applies UTS #46 to a
host:
- it drops 270 default-ignorable code points: U+00AD, U+034F, U+180B-180D/F, U+200B, U+2060, U+2064, U+FE00-FE0F,
  U+FEFF, U+1BCA0-1BCA3 and U+E0100-E01EF;
- it maps U+3002 and U+FF61 to `.`.

`canonical-text.ts` does neither, so `url-pieces.ts:44-52` compares the shown label with values that still hold
those characters. `host-map.ts` enumerated every code point; there is no other difference.

Repro with `p1.ts` and `fuzz-ignorable.ts`, through `buildRunLog`:
- **Soft hyphens.** Fill `abc­def­ghi­jkl`, then `goto` `https://abc­def­ghi­jkl.shop.test/p`.
  The step target, navigation, request, block, error and tail all read `https://abcdefghijkl.shop.test/p`.
- **Ideographic full stops.** Fill `qvz。jky。wqz` (labels of 3 characters or fewer). The result is
  `https://qvz.jky.wqz/p`.

Expected: `[redacted]` pieces, as the same values give with ASCII dots or with any 4-character run.

This happens 2,000 times in 2,000 when the separator comes every 3 characters or fewer, and never in the control.

It is outside the spec's canonical form (NFKC plus full case folding), but it falsifies these claims:
- design.md:112: "IDNA … happen[s] before the check";
- README.md:526-528: "a lower-cased or punycode host … no 4 characters of it stay";
- SECURITY.md:92: "no rewrite by a browser can keep part of a value".

The realistic case is narrow: a short-label domain typed with an IME full stop, or invisible characters inside a
value.

Fix: drop `Default_Ignorable_Code_Point` and map U+3002 and U+FF61 to `.` on both sides of the canonical form, or
document the residual.

**W4. A combining mark next to a value hides the whole value in free text.** `canonical-text.ts:78-85` joins a mark to
the character before it, even across a value boundary. Repro with `p2.ts`:

| Value | Text | Output | Expected |
| --- | --- | --- | --- |
| `secret` | `error: secreť end` | unchanged (`secreť`) | `error: [redacted]…` |
| `Kennwort-Pruefe` | `button "Kennwort-Pruefé"` | unchanged | `[redacted]` |
| `́secret-pw` | `typed ésecret-pw here` | unchanged | `[redacted]` |

The output holds every code point of the value. A mark that does not compose with the letter (`t` + U+0301) is
blanked, so only composing marks hide the value.

This is consistent with the spec's "character with its combining marks", so it is a residual. It needs a page that
writes a bare mark after a value, and it is not in design.md "Residuals" (only Hangul is).

Fix: document it, or also match on the decomposed form.

**W5. Two encodings outside the variant list keep a value that has no unencoded 4-character run.** The variants are
built in `value-variants.ts:65-76`, and a piece is percent-decoded only once (`url-pieces.ts:82`). Repro with `p9.ts`
and `p1.ts`:

| Value | Address | Result in the step target, navigation and error |
| --- | --- | --- |
| `how to fix my car` | `https://shop.test/search/how+to+fix+my+car` | kept verbatim (`+` for space) |
| `пароль-секрет` | `https://shop.test/s/` + double `encodeURIComponent` | kept verbatim in every field |

Free text `Error: no results for how+to+fix+my+car` is also unchanged.

A value with a run of 4 survives either encoding and blanks the segment. For example, `red running shoes` gives
`…/search/[redacted]`. So this only affects values of short words, or values dense with non-ASCII characters.

This is outside the spec's list ("percent-encoded and browser path-encoded"). Still, `+`-for-space and double
encoding are common in search routes.

Fix: add the form-encoded (`+`) variant, and decode a piece's escapes up to a small fixed depth in the shown view. Or
document the limit.

**W6. Free text only reads URLs that start with `scheme://`, so other URL forms keep their query, fragment and
credentials.** `url-spans.ts:7` and `:33-41`. Repro with `p4.ts`, `cleanLogText` with any values:

| Free text | Output |
| --- | --- |
| `page.goto: net::ERR_ABORTED at about:blank?token=SECRET#frag` | unchanged |
| `at https:/user:pw@shop.test/x?token=SECRET#frag` | unchanged |
| `at https:\\user:pw@shop.test\x?token=SECRET#frag` | unchanged |
| `navigated to mailto:ana@example.test?subject=SECRET&body=x` | unchanged |

As URL fields, the same strings give `about:blank` and `https://shop.test/x`.

This also covers the 12 `fuzz-url` cases. One example: value `kv:QKQ~0z\`ñ ` typed as a relative URL. It is echoed
upper-case and parsed as the opaque URL `kv:QKQ~0Z\`%C3%91`, which stays whole in the error, warning and tail.

Expected, from `spec.md:7`: "Every URL in run.json, in markers and in any message MUST lose its query, its fragment
and its credentials". Engine messages quote browser-serialized URLs, which carry `//` for web schemes, so
reachability is low.

Fix: also open spans at other schemes, and at a web scheme followed by any mix of `/` and `\`. Or scope the spec
sentence to `scheme://` URLs.

**W7. The nested-URL check misses encoded and slash-less nested URLs.** `url-pieces.ts:55-66` only cuts at a literal
`scheme://` or `//…@`. Repro with `p5.ts`, both as a URL field and in free text:

| Address | Result |
| --- | --- |
| `https://a.test/redirect/https%3A%2F%2Fuser%3Apw%40inner.test%2Fx%3Ftoken%3DSECRET%23frag` | kept verbatim |
| `https://a.test/r/https:/user:pw@inner.test/x` | kept |
| `https://a.test/r/https:user:pw@inner.test/x` | kept (WHATWG reads `user:pw` as credentials) |
| `https://a.test/r/%2F%2Fuser:pw@b.test/x` | kept |
| `https://a.test/proxy/https%253A%252F%252Fcdn.test%252Fimg%253Fsig%253DSECRET` | kept |

Expected, from `spec.md:7`: "a URL nested in the path of another one (any scheme, …) MUST be written `[url]`".

Typed values inside are still caught by the decoded view. The risk is a server token or credential in a redirect or
proxy path, which this change set out to drop.

Fix: run the nested check on the percent-decoded path as well. Treat a web scheme followed by `:` and any slashes as
nested.

**W8. The degraded log keeps a step's page tag.** `build-run-log.ts:184` writes `sanitize(tag + DEGRADED_TEXT)`.

Repro with `p3.ts`: fill `page2` plus a value over the budget, then a `goto` on page2.
- Observed: step target `[page2] [withheld]`, and `JSON.stringify(log)` contains `page2`.
- A click on the same page gives `[withheld]`.
- Expected, from `spec.md:183-188`: every free-text field holds the fixed placeholder and no typed value appears.
  README.md:546 says the same.

Related: `parse-recording.ts:147` only checks that `pageId` is a string. The label is never scanned for URL spans
(`clean-log-text.ts:197-199`), so a hand-edited `pageId` keeps a URL whole:
- normal log: `https://user:pw@x.test/?q=SECRET` gives `[https://user:pw@x.test/?q=SECRET] https://shop.test/a`;
- degraded log: `[https://user:pw@x.test/?q=SECRET] [withheld]`.

The recorder only writes `pageN`, so this is a coincidence or a hand edit.

**W9. The documentation claims more than the code delivers.**
- README.md:526-528 and SECURITY.md:91-92 claim no browser rewrite keeps part of a value (false: W3).
- README.md:548-549, design.md:180-182 and `redaction-budget.ts:3-9` give 0.1 to 0.25 s, "a fifth of a second" (false:
  W1, W2).
- README.md:503 and SECURITY.md:80 say "no query, no fragment, no credentials" (false: W6, W7).
- README.md:546 says every free-text and address field is withheld (false: W8).
- The residuals (IPv4 written in hex or short form, Hangul jamo, and W3, W4) are listed only in design.md:148-156;
  README and SECURITY do not mention them.

### SUGGESTION
1. **The context is 3 UTF-16 units, not 3 characters.** See `clean-log-text.ts:116-117` and `redact-url.ts:17`.
   Value `𝒳𝒳𝒳h-zzz` on `𝒳𝒳𝒳https://a.test/p` gives the text unchanged; with BMP context (`QQQ…`) it gives `[url]`. At
   most 2 URL characters take part (the head of the scheme or the tail of the last segment), but `spec.md:7` says "3
   characters". Slice by code points.
2. **A bare IPv6 URL at the end of free text.** `see https://[::1] and …` gives `see [url]] and …`, because `]` is
   wrapper punctuation (`url-spans.ts:15`). Browser-serialized URLs carry a `/`, so only raw text is affected.
3. **Three mutants survive, none of them a safety mutant.** An `about:` path written as one piece. A nested cut at the
   scheme instead of at the start of its segment. An IPv6 host split on dots, which is equivalent to the original.
   Pin the first two if they are intended. 9 of the 12 mutants in my batch were killed.
4. **Pin the exact spec example** `ana@example.com` giving `https://shop.[redacted].[redacted]/cart` in a test. It
   behaves as specified (`p8.ts`), but today only the analogous `K9.co:8080` test (`redact-url.test.ts:40`) covers it.
5. **Over-redaction is reasonable and documented.** Measured with `overred.ts` on 20,000 URLs over 15 sites that hold
   no typed value:
   - a typed `.com` e-mail (gmail or corporate) blanks a piece in 66.7% of URLs, 13 to 14% of all pieces; mostly the
     `com` label, for example `https://www.amazon.[redacted]/account/orders`;
   - an `.es` address, a password, a full name, a search phrase and a 6-digit code each blank 0%.

   README.md:529-531, SECURITY.md:90-91 and design.md:120-137 state the trade-off honestly. Hosts stay recognizable,
   so this is a usability cost, not a defect.
6. **IPv4-mapped IPv6.** `[::ffff:192.168.10.20]` is written `[::ffff:c0a8:a14]` and kept, with the value
   `192.168.10.20`. It belongs to the same class as the declared IPv4 residual; list it there.
7. **Process note.** Restore or document the `gentle-ai sdd-verify-validate` command. It is listed in `help` without a
   name and rejected as unknown.

## Round-1 and round-2 findings
| Finding | Status at 6b415e5 |
| --- | --- |
| R1 CRITICAL: URL fields reduced before redaction | closed. The decoder keeps raw URLs, `describeStep` reduces only for the TUI, and the run log reads `event.url` raw (`build-run-log.ts:66-67`) |
| R1 W1: credentials survive when `about://` is nested in a web URL | closed: `[url]` (`clean-log-text.test.ts:217-232`) |
| R1 W2: budget checked after the expensive work | closed: the bound is checked before anything is built. A new instance is W1 |
| R1 W3: matcher failure-link output | closed (round 2) |
| R1 W4 and W5: documentation and spec coherence | closed. New gaps are in W9 |
| R1 W6: partial scenarios | closed: the long-paste test runs `runTuiApp`, and the typed-URL forms run through the URL fields |
| R1 S1: hex IPv4 host | accepted as a residual (design.md:150) |
| R1 S2: IDN; S3: URL inside a value; S5: the 13 fold code points; S6: dead `grow`; S7: weak tests | closed |
| R1 S4: marker adjacency | accepted, documented in README and SECURITY |
| R2 CRITICAL: parser normalization, shapes A to E | closed: 0 in `fuzz-url` and `p7.ts` |
| R2 W1: page-tag regression | closed in the normal log; still open in the degraded log (W8) |
| R2 W2: case echoes that change length | closed (full case folding) |
| R2 W3: non-ASCII value that is part of a host label | closed (punycode decoded in the shown view) |
| R2 W4: percent-encoding growth uncounted | closed (`MAX_URL_LENGTH`, escaped length counted). New instances are W1 and W2 |
| R2 W5: documentation | updated. New gaps are in W9 |
| R2 W6: test gaps | closed (property shapes, mutation-pinned tests) |
| R2 S1: leading backslash; S2: `"` in a host; S3: mutants; S4: signal test; S5: spec scope | closed |
| R2 S6: marker adjacency in the documentation | closed |

## Performance (budget 4,000,000; save deadline 8 s; machine load average 3 to 5)
| Shape, sized to just under the budget | Build time |
| --- | --- |
| free text dense with tiny URLs | 78 ms |
| URL fields dense with gram hits | 0.33 s |
| URL fields with 2,000 labels or 2,040 segments | 0.57-0.64 s |
| distinct `%` values | 0.18 s |
| nested schemes | 28 ms |
| `1111://` runs | 8 ms |
| max-length punycode URL fields | 2.1-2.2 s (W2) |
| raw IDN labels | 1.5-5.3 s (W2) |
| combining-mark run, 6.4% / 9.6% of the budget | 7.5 s / 16.8 s (W1) |
| degraded: 3,000,000 marks / 1,000,000-mark value / 50,000,000-character value | 16 ms / 11 ms / 48 ms |

## Spec compliance matrix
Counted from the delta specs: 6 requirements and 39 scenarios.

| Requirement | Scenario | Test (passed at runtime) | Result |
| --- | --- | --- | --- |
| Privacy of the log | URL stripped | `run-log-url-fields.test.ts:60`, `clean-log-text.test.ts:194` | COMPLIANT |
| | Typed values absent | `build-run-log.test.ts:186`, `redact-values.test.ts:60-74` | COMPLIANT |
| | Single-character key hidden | `build-run-log.test.ts:162` | COMPLIANT |
| | Unsafe support ID | `run-markers.test.ts` ("rejects a support ID with markup / over 64 characters") | COMPLIANT |
| | Multi-line value | `build-run-log.test.ts:213` | COMPLIANT |
| | Value containing a scheme separator | `clean-log-text.test.ts:50`, `build-run-log.test.ts:235` | COMPLIANT |
| | Value echoed in a URL | `build-run-log.test.ts:256`, `run-log-url-fields.test.ts:97` | COMPLIANT |
| | Value covering the scheme | `clean-log-text.test.ts:38` | COMPLIANT |
| | Value equal to a scheme | `clean-log-text.test.ts:44` | COMPLIANT |
| | Browser path encoding | `clean-log-text.test.ts:61` | COMPLIANT |
| | Value equal to a host label | `clean-log-text.test.ts:76`, `run-log-url-fields.test.ts:102` | COMPLIANT |
| | Value covering the scheme separator | `run-log-credentials.test.ts` | COMPLIANT |
| | Value ending in wrapper punctuation | `redaction-cases.test.ts:14` | COMPLIANT |
| | Value whose head is not a scheme character | `redaction-cases.test.ts:25` | COMPLIANT |
| | Typed URL with a query, port or credentials | `run-log-url-fields.test.ts:118-177` (`:443`, `:8443`, `admin:Sup3rPw@`) | COMPLIANT |
| | Value cut by a URL reduction | `run-log-url-fields.test.ts:36`, `clean-log-text.test.ts:203` | COMPLIANT |
| | URL nested in another scheme | `clean-log-text.test.ts:217-232` | COMPLIANT |
| | Value overlapping a URL partly | `redaction-cases.test.ts:67` | COMPLIANT |
| | Value in the query of a URL | `redaction-cases.test.ts:72-76` | COMPLIANT |
| | Value a parser trimmed | `clean-log-text.test.ts:70`, `url-fields-property.test.ts:224` | COMPLIANT |
| | Schemeless typed address with a default port | `url-fields-property.test.ts:227` (no run kept); exact `https://[redacted].[redacted]/[redacted]` confirmed by `p7.ts` | COMPLIANT |
| | Value in part of a non-ASCII host label | `redact-url.test.ts:54`, `url-fields-property.test.ts:233` | COMPLIANT |
| | Value echoed in another case | `redaction-cases.test.ts:222`, `canonical-text.test.ts:29` | COMPLIANT |
| | Value equal to a page tag | `run-log-url-fields.test.ts:76` | COMPLIANT (the degraded log differs, W8) |
| | Piece that only shares a run with a value | `redact-url.test.ts:40` (analogous `K9.co:8080`); exact example confirmed by `p8.ts` | COMPLIANT (SUGGESTION 4) |
| URLs in free text are taken whole | Apostrophe in the path | `clean-log-text.test.ts:91-93` | COMPLIANT |
| | Quoted URL | `clean-log-text.test.ts:120-122` | COMPLIANT |
| | Double-quoted URL | `clean-log-text.test.ts:130,137-140` | COMPLIANT |
| | Nested URL | `clean-log-text.test.ts:111-117`, `redact-url.test.ts:76` | COMPLIANT |
| Typed values are redacted at any length | Very long typed value | `run-log-service.test.ts:156` (20,000), `build-run-log.test.ts:410` | COMPLIANT |
| | Pasted lines with a shared prefix | `redaction-budget.test.ts:44` (24,000 lines) | COMPLIANT |
| | Same value filled many times | `redaction-budget.test.ts:55` (100 fills) | COMPLIANT |
| Run log redaction has a work budget | Work over the budget | `redaction-budget.test.ts:210` | COMPLIANT |
| | Paste turned down before its variants are built | `redaction-budget.test.ts:201` | COMPLIANT |
| | Very long URL | `redaction-budget.test.ts:258-268` | COMPLIANT |
| | Signal during a replay with a long paste | `long-paste-signal.test.ts` (real SIGTERM through `runTuiApp`, exit 143) | COMPLIANT |
| Terminal hang-up cancels the replay (cli) | Terminal closed during a replay | `hangup-cli.test.ts`, `run-replay-command.test.ts:457` | COMPLIANT |
| Exit codes and cancellation (cli) | Ctrl+C | `run-replay-command.test.ts:429` (130), `exit-code.test.ts` | COMPLIANT |
| | SIGTERM | `run-replay-command.test.ts:443`, `exit-code.test.ts:14` | COMPLIANT |

Scenarios: 39/39 compliant. Requirements: 6/6 by their scenarios. Two requirements carry WARNING-level text gaps:
- "Privacy of the log": W3 to W7;
- "Run log redaction has a work budget": W1, a MUST that the scenarios do not exercise.

## Design coherence
| Decision | Followed | Notes |
| --- | --- | --- |
| URL fields reach the builder raw; a page tag is read with its address | Yes | `build-run-log.ts:61-78`; the degraded path differs (W8) |
| Canonical form: NFKC per character with marks, full fold, dot above dropped, `\` read as `/` | Yes | Residuals W3, W4 |
| One matcher and one gram index per run log, linear to build | Yes | `redact-values.ts:125-137`, `gram-index.ts` |
| Per-piece rule, two views, 3 characters of context, `[url]` for a blanked scheme, a separator-only run, a parse failure, or a URL over 4,096 | Yes | Context is 3 code units (SUGGESTION 1) |
| Nested URL: `scheme://` or `//…@` | Yes as designed | The design's definition misses encoded forms (W7) |
| Spans from `scheme://` to whitespace, `<` or `>`; `"` stays inside | Yes | Spec scope (W6) |
| Final pass with private-use markers | Yes | Mutation-pinned |
| Budget counted before work; degraded path linear | Yes | The count does not bound time for W1 and W2 |
| Measured timings 0.1 to 0.25 s | No | W1, W2 |

## TDD compliance (Strict TDD)
| Check | Result |
| --- | --- |
| TDD evidence reported | Yes: "Round 3: TDD evidence" in `apply-progress.md` lists the RED test and failure message for R4-Y, Z, X, W, AB, AC, AD (3) and AA, plus the mutation pass (30/30 after febccfb) |
| All tasks have tests | 10/10 code tasks; R4-AG and R4-AH are documentation |
| RED confirmed (tests exist) | Yes: every listed test file exists |
| GREEN confirmed (tests pass) | 346/346 run-log tests and 100/100 related tests |
| Triangulation | Adequate: property shapes, mutation-pinned cases, more than one value per behavior |
| Safety net | Modified files kept their earlier tests; the `fold-case` tests moved to `canonical-text.test.ts` |
| Assertion quality | No tautologies, ghost loops or type-only assertions. The property tests assert empty leak lists after a non-trivial generator, with RED evidence from the round-2 shapes |

Test layers:
- Unit: 19 files under `tests/unit/replay-run-log/`.
- Integration: `long-paste-signal`, `node-run-log-store`, `hangup-cli` and `run-log-wiring`.
- No E2E (no browser is used).

Coverage: not run (`pnpm test:coverage` is deferred to CI).

Quality metrics:
- Scoped ESLint: 0 errors.
- Typecheck: not run (deferred).

## AGENTS.md on touched code
These checks pass:
- **Lint limits.** Scoped `lint:strict` rules are clean: functions of at most 40 lines, files of at most 300 lines
  (`redaction-work.ts` has 316 raw lines, under the limit with blanks and comments skipped), at most 3 parameters,
  depth at most 3, `is`/`has` booleans, kebab-case file names.
- **No `console`.** There is none in `src/replay-run-log`.
- **Layering.** The domain imports only `src/shared/domain` and its own modules, so it is pure and no feature imports
  another.
- **Dependencies.** No dependency changed.
- **Commits.** All 16 round-3 commits are Conventional Commits, with no AI attribution and no `Co-Authored-By`.

## Post-verify state

Added at archive time. The findings above describe the state at verification time. Round 4 was stopped by the owner's plan-limit decision before any commit, so none of the warnings or suggestions was fixed in code: all of them stay open as follow-ups.

Open warnings:
- W1: canonicalization is quadratic with long runs of combining marks, so the work budget no longer bounds time.
- W2: punycode decoding lower-cases per digit (quadratic per label).
- W3: default-ignorable code points and ideographic dots in hosts are not modeled, so part of a value can survive in a host.
- W4: a combining mark next to a value hides or misses the value in free text.
- W5: plus-as-space and double percent-encoding keep a value that has no unencoded 4-character run.
- W6: free-text URL forms without `//` keep their query, fragment and credentials.
- W7: percent-encoded or slashless nested URLs are not cut.
- W8: the degraded log keeps the step's page tag.
- W9: documentation claims that were false. Fixed at archive time by rewording README.md and SECURITY.md and adding a "Known limitations" note to both (no code change).

Open suggestions: the 3-unit context (UTF-16 units, not characters), a bare IPv6 URL at the end of free text, three surviving non-safety mutants, pinning the exact `ana@example.com` spec example, over-redaction of `.com` labels (documented), IPv4-mapped IPv6 residual, and the missing `gentle-ai sdd-verify-validate` command.
