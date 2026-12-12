# Fix recording restart review findings

## Why

The PR review found cases where a restart could silently change the recorded browser, a replay could navigate to the wrong page after a paused history gap, and the TUI could misrepresent or hide restart state.

## What changes

- Keep restart browser metadata consistent by refusing a renewed launch plan that resolves to a different browser choice.
- Preserve replay navigation fidelity when pause reconciliation omits intermediate browser-history entries.
- Preserve capture state already published by the replacement browser when restart completion arrives.
- Show a truthful failure status and keep restart confirmation actionable in constrained frames.
- Strengthen the restart flow test so its empty-timeline assertion follows a populated timeline.
- Use Windows directory junctions in existing symlink tests so local quality gates do not need admin privileges.
- Narrow the mTLS test server's request socket at runtime before reading its peer certificate; current CI's newer ESLint/type-aware rule rejects the unchecked `TLSSocket` assertion.

No recording schema or event-kind changes are introduced.

## Impact

- A restart whose requested browser is no longer available fails visibly instead of silently switching browsers; retry remains available.
- Replays after a paused navigation gap use destination navigation where the recorded history no longer matches the live browser history.
- Existing recordings remain compatible.
- The mTLS fixture keeps logging the accepted client certificate, while an unexpected non-TLS socket fails its TLS invariant explicitly instead of relying on an unchecked assertion.
