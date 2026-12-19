# Delta for cli

## ADDED Requirements

### Requirement: Chain completion is silent in the CLI

When `browser-recorder replay` runs a recording with a certificate, the server trust completion MUST add nothing to stdout or stderr, whether it accepts intermediates, accepts none or fails. On success, stderr MUST stay empty as before. When the chain stays incomplete, the browser's own TLS error is the only report, through the existing replay failure output. The exit codes MUST NOT change because of completion.

#### Scenario: Completion succeeds
- GIVEN a certificate recording whose completion accepted an intermediate and a script that succeeds
- WHEN the CLI replays it
- THEN stderr is empty, the exit code is 0 and stdout is what it was before this feature

#### Scenario: Completion fails
- GIVEN a completion port that rejects and a script that succeeds
- WHEN the CLI replays it
- THEN stderr is empty and the exit code is 0

#### Scenario: Chain stays incomplete
- GIVEN a completion that accepted nothing and a script that fails with a TLS verification error
- WHEN the CLI replays it
- THEN the output is the existing replay failure output for that error, with no extra completion line, and the exit code is 1

#### Scenario: No certificate
- GIVEN a recording without a certificate
- WHEN the CLI replays it
- THEN the completion port is never called and the output equals the output before this feature
