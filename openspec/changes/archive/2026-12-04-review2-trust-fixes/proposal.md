# Proposal: review 2 trust fixes (area A)

## Why

Self-review pass 2 of the certificate vault and recording capture found one
data-loss warning and two behaviour gaps.

## Scope

- A2-2: the vault store caches its master key for the process. After a reset
  (the vault folder deleted, which the app's own error message asks for) a
  re-import in the same session sealed the new vault with a key no keystore
  held, so a restart reported `key-missing`. The cache is now trusted only
  while a vault file stands behind it.
- A2-4: pass 1 silently changed the time-window redirect rule to count only
  actions on the same page. The spec says that rule is unchanged, and it is
  the safer one for a navigation the page did not start (a typed URL after a
  click in another tab must stay a `goto`). The session-wide rule is restored
  and both sides are pinned by tests.
- A2-5: consecutive waits on different origins no longer merge, so every hop of
  an SSO chain is a blocking replay step. Per-session noise in the path (for
  example `;jsessionid=...`) must not be part of the recorded pattern. The
  recording now strips `;name=value` path parameters from every
  `wait-for-url` URL.

Not in scope (other agents): A2-1 replay arming, A2-3 OpenSSL gate, A2-6 Node
message.

## Follow-ups

- A2-5, replay side. The step model has no "optional hop" flag, and the
  replayed comparison (`originAndPath` in `settle-prelude.ts` and
  `render-step.ts`) lives in script-generation. Stripping the recorded pattern
  is only half of the fix: the replay must also strip `;name=value` from the
  observed navigation pathname before comparing, otherwise a live URL that
  carries `;jsessionid=NEW` still does not equal the clean pattern. Likewise,
  making only the last hop of an actionless chain required needs a step flag
  and a renderer change. Both belong to script-generation.
