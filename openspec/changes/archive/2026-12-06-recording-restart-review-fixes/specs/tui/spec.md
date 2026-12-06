# Delta for tui

## Requirements

### Requirement: Restart progress and failure on screen

After a restart succeeds, completion MUST preserve any events, pending dialog, or crash notice already published by the replacement capture; the old capture state is cleared when restart begins. After a restart failure, the header MUST NOT claim `REC` or `PAUSED` while no browser is running.

#### Scenario: Replacement capture updates before restart completes
- GIVEN a replacement browser publishes events or a pending dialog while attaching
- WHEN restart completion is reduced
- THEN the newly published capture state remains visible

#### Scenario: Restart failed status
- GIVEN a restart failed and no browser is running
- WHEN the recording screen renders
- THEN the header shows a failure state, not `REC` or `PAUSED`

### Requirement: Restart confirm

The restart confirmation MUST respect the available banner rows and MUST keep the `[y/N]` answer visible. If the full consequence text does not fit, the screen MUST use a concise prompt that still indicates restart and discarded events.

#### Scenario: Confirmation with warnings and one banner row
- GIVEN the minimum supported frame has multiple warnings and only one row left for the restart confirmation
- WHEN the frame renders
- THEN the concise restart/discard prompt and `[y/N]` are visible
