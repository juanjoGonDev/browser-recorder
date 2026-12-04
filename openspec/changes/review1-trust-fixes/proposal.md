# Proposal: review1-trust-fixes

Self-review pass 1, area A (certificate vault, server trust, recording
capture, shared kernel) of PR #22 found one major and five minor issues. This
change fixes them inside the same pull request.

| Id | Finding                                                                                          | Fix                                                                            |
| -- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| A1 | SECURITY.md says the app listens on no port and sends nothing; a certificate launch does both    | Rewrite the paragraph, add a limit entry, add a README note, extend a docs test |
| A2 | The Node floor `>=22.19.0` admits 23.x and 24.0-24.4, which lack `tls.setDefaultCACertificates` | Floor becomes `^22.19.0 \|\| >=24.5.0` in code, `engines` and docs              |
| A3 | `describeStep` keeps the payload of `data:`, `file:` and `blob:` URLs, and `run.json` stores it  | Reduce those URLs like `reduceUrl`                                             |
| A4 | "Acted since" counts actions in any tab, so a self-reload can become a `wait-for-url`            | Track the last action per page for the page-initiated same-URL rule            |
| A5 | The chain probe and issuer fetcher ignore `HTTPS_PROXY`                                          | Document the limitation (no proxy support)                                     |
| A6 | Two tests assert nothing real                                                                    | Rewrite or delete them                                                         |

## Evidence for A2

`tls.setDefaultCACertificates` is documented with `added: v22.19.0` in the
v22.19.0 `doc/api/tls.md`, and is absent from the v24.4.1 `tls.md` while the
v24.5.0 one documents it. `@types/node` marks it `@since v24.5.0`. The
22.x line received it as a backport, so 23.x (no backport) and 24.0-24.4 lack
it.

## Design notes

- A4: `NavigationHistory` gains `lastPageActionAtMs`, the last action received
  on that page. `lastActionAtMs` stays session-wide because an action in one
  tab does cause a navigation or a new tab elsewhere inside the action window.
  Only `hasActedSince` (the "acted since this page's previous navigation"
  question, used by the same-URL page-initiated rule and the redirect rule)
  moves to the per-page value. A cross-tab action therefore no longer turns a
  self-reload into a `wait-for-url`.
- A3: `placeOf` delegates to `reduceUrl`-style reduction for non-web schemes
  and keeps origin plus path for web URLs, which is what SECURITY.md promises
  for `run.json`.
- A5 is documentation only by owner instruction; no proxy support is added.
