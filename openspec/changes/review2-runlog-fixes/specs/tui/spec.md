## MODIFIED Requirements

### Requirement: Relaunch with the legacy provider

The relaunch MUST also be skipped when the Node build does not use OpenSSL 3 or later (or does not report it), because older builds reject `--openssl-legacy-provider` and need no provider. The same gate MUST apply to every other spawn that passes the flag: the certificate inspector and a certificate replay MUST NOT carry it on such a build. The child MUST be started with `DEBUG` and `DEBUG_FILE` removed from its environment, matched case-insensitively. All other rules of the requirement are unchanged.

#### Scenario: Old OpenSSL
- GIVEN Node reports OpenSSL `1.1.1w`
- WHEN the TUI starts, a certificate is inspected or a certificate replay spawns
- THEN no spawn carries `--openssl-legacy-provider`

#### Scenario: Lowercase debug variable
- GIVEN an environment holding `debug` and `Debug_File`
- WHEN the TUI restarts itself
- THEN the child environment holds neither
