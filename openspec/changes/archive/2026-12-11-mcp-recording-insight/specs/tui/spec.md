# Delta for tui: the edit grant

## MODIFIED Requirements

### Requirement: MCP screen

The main menu MUST offer "MCP" before "Quit". The MCP screen MUST list the
known clients with their status (pending, allowed, revoked) and their read,
replay and edit grants, the most recent activity entries, and the keys to
change them. `r` and `p` MUST toggle the read and replay grants of the selected
client and allow it. `e` MUST turn the edit grant off at once, and MUST turn it
on only after a y/n question that says the client will read every step,
typed text included but passwords and sensitive inputs hidden, and, with
Replay, run recordings up to a step to look at the page. `x` MUST revoke the
client (status revoked, every grant off); `f` MUST ask y/n before forgetting
it; `c` MUST show the connect instructions; Esc MUST leave a mode, then return
to the main menu. The screen MUST reload its data while it is shown, so a
client that just connected appears as pending. The client rows and key hints
MUST fit 80 columns.
(Previously: read and replay grants only.)

#### Scenario: Grant a pending client
- GIVEN a pending client selected on the MCP screen
- WHEN the user presses `r`
- THEN the client shows as allowed with read on, replay off and edit off

#### Scenario: Edit asks first
- GIVEN an allowed client with edit off
- WHEN the user presses `e` and then `n`
- THEN edit stays off
- AND pressing `e` then `y` turns it on, and pressing `e` again turns it off without a question

#### Scenario: Revoke
- GIVEN an allowed client with every grant
- WHEN the user presses `x`
- THEN it shows as revoked with every grant off

#### Scenario: Forget asks first
- GIVEN a selected client
- WHEN the user presses `f` and then `n`
- THEN the client is still listed
- AND pressing `f` then `y` removes it

#### Scenario: Connect instructions
- GIVEN the MCP screen
- WHEN the user presses `c`
- THEN the screen shows the `claude mcp add` command and the JSON entry, both built from this installation's Node and entry paths

#### Scenario: No clients yet
- GIVEN no client ever connected
- WHEN the MCP screen opens
- THEN it says so and points to `c` for the connect instructions
