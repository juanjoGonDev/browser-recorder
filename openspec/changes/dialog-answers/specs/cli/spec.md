# Delta for cli: dialog answers

## ADDED Requirements

### Requirement: Ask for a missing dialog answer

With a terminal on stdin and stdout the command MUST let the script ask: it MUST show the dialog type and text (sanitized), read `a` (accept) or `d` (dismiss) for an alert, confirm or beforeunload dialog and a line of text for a prompt (empty text and an empty line accept with the default value), and send the answer. Without a terminal, for example with `--input-file -` or in CI, the script MUST NOT be allowed to ask: the run fails with the script's error naming the dialog. Ctrl+C while asking MUST cancel the replay as it does at any time.

#### Scenario: Confirm with a terminal
- GIVEN a replay that meets a confirm with no recorded answer and a terminal
- WHEN the person types `a`
- THEN the replay continues and the dialog is accepted

#### Scenario: No terminal
- GIVEN the same replay with no terminal
- WHEN the confirm opens
- THEN the command exits with a failure that names the dialog and never reads input
