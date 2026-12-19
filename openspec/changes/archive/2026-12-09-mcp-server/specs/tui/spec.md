# TUI delta: MCP screen

## ADDED Requirements

### Requirement: MCP screen

The main menu MUST offer "MCP" before "Quit". The MCP screen MUST list the
known clients with their status (pending, allowed, revoked) and their read and
replay grants, the most recent activity entries, and the keys to change them.
`r` and `p` MUST toggle the read and replay grants of the selected client and
allow it; `x` MUST revoke it (status revoked, every grant off); `f` MUST ask
y/n before forgetting it; `c` MUST show the connect instructions; Esc MUST
leave a mode, then return to the main menu. The screen MUST reload its data
while it is shown, so a client that just connected appears as pending.

#### Scenario: Grant a pending client
- GIVEN a pending client selected on the MCP screen
- WHEN the user presses `r`
- THEN the client shows as allowed with read on and replay off

#### Scenario: Revoke
- GIVEN an allowed client with both grants
- WHEN the user presses `x`
- THEN it shows as revoked with both grants off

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
