# Delta for tui

## ADDED Requirements

### Requirement: Replay result shows the run folder

After a replay ends, whatever the outcome (success, failure, block, cancel), the TUI MUST show the run folder path in the result view when the replay created one, and MUST NOT show it when none exists (for example a certificate fail-fast). The path MUST be selectable text on its own line, never truncated into an ambiguous form for the supported width (it MAY wrap). The TUI MUST NOT show any evidence content. The result view MUST stay dismissible and the library usable.

#### Scenario: Success shows the folder
- GIVEN a replay that succeeded and created `recordings/demo/runs/<timestamp>`
- WHEN the result is shown
- THEN the view shows that absolute path

#### Scenario: Failure shows the folder
- GIVEN a failed replay
- WHEN the result is shown
- THEN the failure message and the folder path are both visible

#### Scenario: No folder, no line
- GIVEN a replay that failed with `certificate-expired`
- WHEN the message is shown
- THEN no run folder line is present

#### Scenario: Pure rendering
- GIVEN a fixed state with a run folder and 80x24 size
- WHEN rendered twice
- THEN the output strings are equal

### Requirement: Block message in the TUI

When a replay is blocked, the TUI MUST show a visible message naming the step, the vendor (or that the vendor is unknown), the HTTP status and the support ID when known, then the run folder path. The message MUST be secret-free, contain no URL query, fragment or credentials, and the library MUST remain usable.

#### Scenario: F5 block
- GIVEN a replay blocked by F5 with status 200 and ID `123456789012345`
- WHEN the result is shown
- THEN the message names F5, status 200 and the ID, and shows the run folder

#### Scenario: Unknown vendor
- GIVEN a replay blocked by HTTP 403 with no signature
- WHEN the result is shown
- THEN the message says the site answered 403 with no known vendor, and shows the folder

#### Scenario: Library stays usable
- GIVEN the block message is displayed
- WHEN a key dismisses it
- THEN the library is shown and navigable

#### Scenario: No sensitive text
- GIVEN a block at `https://a.test/p?token=abc` after a secret fill
- WHEN the frame renders
- THEN the frame contains neither `token=abc` nor the fill value
