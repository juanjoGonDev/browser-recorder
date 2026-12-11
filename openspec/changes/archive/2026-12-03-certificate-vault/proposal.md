# Proposal: Certificate vault

## Intent

Some client sites require a client certificate (.p12/.pfx, for example FNMT). Recordings and replays cannot present one today, and a plaintext password file is not acceptable. The owner wants to import a certificate once, keep it encrypted locally, and have the recordings that need it use it automatically.

## Scope

### In Scope
- Vault in `<appDataRoot>/certificates/`: AES-256-GCM, random IV per write, metadata encrypted too (FNMT subjects carry the DNI).
- Random 32-byte master key in the OS keystore, secrets always on stdin: macOS `security -i`, Windows DPAPI CurrentUser via PowerShell (wrapped blob in app-data), Linux `secret-tool`. Without a usable keystore, import refuses; no plaintext key fallback.
- Import check in a short-lived `process.execPath --openssl-legacy-provider` child (pfx + password on stdin): subject CN, expiry, SHA-256 fingerprint, or a typed error (wrong password / not a certificate / unsupported).
- TUI "Certificates" menu: list (label, CN, expiry, valid / expiring soon / expired), import (path, label, masked password), rename, delete with confirmation.
- Assignment `{ certificateId, origins[] }` stored on the recording. Default origins: https origins of `startUrl`, `goto`, `wait-for-url`, `page-opened`; editable as text. Library key `c` assigns, unassigns and edits origins.
- Recording: optional certificate (default none), origins prefilled from the start URL and merged with derived ones on save. The TUI relaunches itself once with the flag (loop-guarded).
- Replay (TUI and `browser-recorder replay`): child spawned with the flag, secrets never in argv; a missing, expired or unreadable certificate fails fast with a secret-free message.
- Minor bump (0.2.0 to 0.3.0); README, SECURITY.md and the AGENTS.md feature list updated.

### Out of Scope
- Smart cards, DNIe and other hardware tokens; PEM key + certificate pairs.
- Sharing certificates between machines; auto-renewal; certificate management from the CLI.
- Detecting or importing certificates installed in the OS store (macOS Keychain, Windows store, NSS): macOS `security export` cannot export a single identity and would export all of them. Certificates enter only from a `.p12`/`.pfx` file.

## Capabilities

### New Capabilities
- `certificate-vault`: key custody, encrypted storage, import check, rename/delete, validity status, secret handling.

### Modified Capabilities
- `tui`: Certificates menu, masked input, library `c` action, optional certificate when recording, legacy-provider relaunch.
- `script-library`: optional certificate assignment on the recording (schema v2 optional field); assign, unassign, edit origins.
- `recording-capture`: launch with the chosen certificate for its origins.
- `script-generation`: the script loads the certificate handed over by the parent.
- `replay`: legacy flag, secret hand-off, fail fast.
- `cli`: certificate failures on stderr with a non-zero exit.

## Approach

- New `src/certificate-vault/` (domain, application + ports, adapters), wired only in `src/composition/`. Patchright stays the only runtime dependency; dependency-cruiser rules untouched.
- Patchright parses the pfx in-process and legacy RC2/3DES p12 needs `--openssl-legacy-provider`, so every process that checks or launches with a certificate carries the flag.
- Replay hand-off: first stdin line, before the `abort` protocol, preferred over env; the design decides.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/certificate-vault/` | New |
| `src/main.ts`, `src/composition/` (services, `launch-replay`) | Modified |
| `src/replay/`, `src/script-generation/domain/{launch,script}-prelude.ts` | Modified |
| `src/script-library/`, `src/recording-capture/adapters/` | Modified |
| `src/tui/` (menu, library, form, masked field) | Modified |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| A secret reaches argv, logs or disk | Med | stdin only; tests scan argv, env, files and messages |
| Keystore missing or reset | Med | Clear refusal; unreadable vault fails fast and asks to re-import |
| Relaunch breaks TTY, signals or exit code | Med | Inherit stdio, forward signals and exit code, env guard |
| Origins miss a redirect target | Med | Editable origins; derived ones merged on save |

## Rollback Plan

Revert the squash commit. The assignment is an optional field the previous parser ignores, so recordings stay valid. `certificates/` and the keystore entry can be deleted by hand.

## Dependencies

- OS tools: `security` (macOS), PowerShell (Windows), `secret-tool` from libsecret (Linux).

## Success Criteria

- [ ] A legacy FNMT p12 imports; a wrong password says so; no plaintext secret on disk.
- [ ] A headless replay presents the assigned certificate to a local mTLS server, from the TUI and the CLI.
- [ ] A recording without a certificate behaves as today.
- [ ] Missing, expired or unreadable certificate: secret-free failure, non-zero CLI exit.

## Proposal question round

Assumptions for the owner to confirm (auto mode, not asked directly):
1. "Expiring soon" means 30 days or less.
2. Deleting an assigned certificate keeps the assignment; those replays fail fast until reassigned; the confirmation shows how many recordings use it.
3. Importing a fingerprint already in the vault is refused.
4. An expired certificate also blocks recording, like replay.
