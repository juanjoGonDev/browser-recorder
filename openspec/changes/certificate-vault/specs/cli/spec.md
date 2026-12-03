# Delta for cli

## ADDED Requirements

### Requirement: Certificate error output

When `browser-recorder replay <name|slug>` fails with `certificate-missing`, `certificate-expired`, `vault-unreadable`, `key-missing`, `keystore-unavailable` or `legacy-provider-unavailable`, the CLI MUST print one secret-free message to stderr, nothing to stdout, and exit 1. The message MUST name the certificate label when known and the recovery action (reassign, re-import or unlock the keystore). It MUST NOT contain passwords, key material or the certificate's source file path; it MAY name the vault folder. No replay script child MUST be spawned.

#### Scenario: Expired
- GIVEN a recording whose certificate is expired
- WHEN `replay demo` runs
- THEN stderr names the label and says it is expired, stdout is empty, the exit code is 1 and no replay script child is spawned

#### Scenario: Missing
- GIVEN the assigned certificate was deleted
- WHEN `replay demo` runs
- THEN stderr says the certificate is missing and suggests assigning another one, exit code 1

#### Scenario: Vault unreadable
- GIVEN a vault that fails authentication
- WHEN `replay demo` runs
- THEN stderr says the vault is unreadable, exit code 1

#### Scenario: Keystore unavailable
- GIVEN the keystore is not usable
- WHEN `replay demo` runs
- THEN stderr gives the platform-specific keystore reason, exit code 1

#### Scenario: No secrets in output
- GIVEN any of the failures with a known password in the vault fixture
- WHEN `replay demo` runs
- THEN neither stdout nor stderr contains the password or certificate bytes

### Requirement: Certificate replay success

A recording with a valid assigned certificate MUST replay through the CLI with the usual output (one stdout line per step, the success summary, empty stderr) and exit 0. For an expiring-soon certificate the CLI MUST print at most one warning line to stderr, containing the label and the days left, and nothing extra on stdout.

#### Scenario: Valid certificate
- GIVEN a passing recording with a valid certificate
- WHEN replayed via `browser-recorder replay`
- THEN stdout has one line per step then the success line, stderr is empty, exit 0

#### Scenario: Expiring soon
- GIVEN a certificate expiring in 10 days
- WHEN replayed
- THEN the replay succeeds with exit 0 and exactly one stderr warning line naming the label and the days left

### Requirement: CLI never relaunches or manages certificates

The CLI replay MUST NOT relaunch its own process: the legacy provider option applies only to the spawned script child. The CLI MUST NOT manage certificates (no import, list or delete subcommand); an unknown certificate subcommand MUST keep exiting 2 with usage on stderr.

#### Scenario: One replay child only
- GIVEN `replay demo` with a certificate
- WHEN run
- THEN exactly one replay script child is spawned and no TUI relaunch occurs

#### Scenario: No certificate subcommand
- GIVEN `browser-recorder certificate list`
- WHEN run
- THEN exit 2 and usage goes to stderr
