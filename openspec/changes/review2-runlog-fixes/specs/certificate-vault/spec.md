## MODIFIED Requirements

### Requirement: Inspection in a child process

The inspector child MUST pass `--openssl-legacy-provider` only when Node reports OpenSSL 3 or later; on older builds it is omitted because it would exit with `bad option`.

#### Scenario: Old OpenSSL
- GIVEN Node reports OpenSSL `1.1.1w`
- WHEN a certificate is inspected
- THEN the child is spawned without `--openssl-legacy-provider`
