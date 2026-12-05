# Delta for tui

## ADDED Requirements

### Requirement: Recording keys and hints

To start over or to continue where it was, the owner first pauses the recording. While recording, the screen MUST offer these keys: `p` pauses, `s` stops and saves, `x` asks to discard; `r` MUST NOT be available. While paused, the screen MUST offer: `p` continues (resume), `r` starts over (asks to restart), `s` stops and saves, `x` asks to discard. Their meaning is unchanged for `s` and `x`. The key hints line MUST list the keys of the current state (`p`, `s`, `x` while recording; `p`, `r`, `s`, `x` while paused; `r`, `x` after a failed restart) with the label of `p` reading `pause` while recording and `continue` while paused, and the paused labels of `s` and `x` shortened to `save` and `drop` so all four fit, and MUST fit the minimum supported width (40 columns) without dropping `s` and `x`. While the recording is stopping, `p`, `r`, `s` and `x` MUST be disabled: the keys do nothing and no second stop or restart starts. While a confirm is open (restart or discard) the other recording keys MUST be ignored until it is answered. While the restart is relaunching, `p`, `r`, `s` and `x` MUST be disabled until it ends in success or failure.

#### Scenario: Hints while recording
- GIVEN a recording that is running
- WHEN the screen renders at 80x24 and at 40x10
- THEN the hints show `p`, `s` and `x` (no `r`), and `p` reads `pause`

#### Scenario: Hints while paused
- GIVEN a paused recording
- WHEN the screen renders
- THEN the hints show `p` reading `continue`, `r` reading `start over`, `s` and `x`

#### Scenario: Keys map while recording
- GIVEN a running recording
- WHEN `p`, `r`, `s` and `x` are pressed in turn
- THEN they request pause, nothing (`r` is not available), stop and discard confirm

#### Scenario: Keys map while paused
- GIVEN a paused recording
- WHEN `p`, `r`, `s` and `x` are pressed in turn
- THEN they request resume, restart confirm, stop and discard confirm

#### Scenario: Keys disabled while stopping
- GIVEN a stop in progress
- WHEN `p`, `r`, `s` and `x` are pressed
- THEN nothing is requested

#### Scenario: Keys disabled while relaunching
- GIVEN a restart in progress
- WHEN `p`, `r`, `s` and `x` are pressed
- THEN nothing is requested

#### Scenario: Pure rendering
- GIVEN a fixed recording state at 80x24
- WHEN rendered twice
- THEN the output strings are equal

### Requirement: Pause banner and frozen clock

While the recording is paused the screen MUST show a `PAUSED` banner, and the elapsed clock MUST stay frozen at the value it had when the pause began and MUST NOT advance on later frames. After the resume the banner MUST be gone and the clock MUST continue from the frozen value. The banner MUST stay visible at the minimum supported size.

#### Scenario: Banner and frozen clock
- GIVEN a recording paused at 00:05
- WHEN frames render 30 s later
- THEN every frame shows `PAUSED` and `00:05`

#### Scenario: Resume continues the clock
- GIVEN a recording paused at 00:05 for 30 s that is then resumed
- WHEN 2 s pass and a frame renders
- THEN the banner is gone and the clock shows about `00:07`

#### Scenario: Banner at the minimum size
- GIVEN a paused recording at 40x10
- WHEN the frame renders
- THEN `PAUSED` is visible

### Requirement: Restart confirm

While paused, `r` MUST open a confirm line that names the consequence in English (the captured events are discarded and the recording starts again with the same setup) and asks `[y/N]`. `y` MUST start the restart; `n`, Return or Escape MUST cancel with nothing changed: events, clock and pause state stay as they were. Any other key MUST be ignored and the confirm stays open, exactly like the discard confirm. The confirm MUST fit 40x10 whole with its `[y/N]`.

#### Scenario: Confirm shown
- GIVEN a paused recording
- WHEN `r` is pressed
- THEN the confirm line is shown with `[y/N]` and nothing is relaunched

#### Scenario: Confirm yes
- GIVEN the restart confirm is open
- WHEN `y` is pressed
- THEN one restart is requested

#### Scenario: Confirm cancel
- GIVEN the restart confirm is open
- WHEN `n`, Return or Escape is pressed
- THEN no restart is requested, the confirm closes and the events, clock and pause state are unchanged

#### Scenario: Confirm ignores other keys
- GIVEN the restart confirm is open
- WHEN a key other than `y`, `n`, Return or Escape is pressed
- THEN nothing happens and the confirm stays open

#### Scenario: Confirm at the minimum size
- GIVEN the restart confirm at 40x10
- WHEN the frame renders
- THEN the whole confirm with `[y/N]` is visible

#### Scenario: Confirm while paused
- GIVEN a paused recording
- WHEN `r` is pressed and then `n`
- THEN the recording is still paused and the clock is still frozen

#### Scenario: Restart is not offered while recording
- GIVEN a running recording that is not paused
- WHEN `r` is pressed
- THEN no confirm opens and nothing is requested

### Requirement: Restart progress and failure on screen

While a restart relaunches the browser the screen MUST say so and show an empty timeline. On success the screen stays, with an empty timeline, the clock restarted, the recording running unpaused and no banner or crash message. While the restart relaunches or after it failed, the elapsed clock shows 0. On failure the screen MUST stay on the recording view and MUST show the failure message in English (whole when it fits, cut after its first rows with a last row that ends with `…` when it does not, like every fitted body) with the hints for the recovery: `r` retries the restart without a confirm and `x` discards. `s` is not offered (Ctrl+C still saves the empty recording). Nothing but the message from the failure is shown: no secrets, no certificate password, no profile path of the real profile other than what the existing profile messages already show.

#### Scenario: Restart in progress
- GIVEN the restart confirmed
- WHEN the relaunch is not finished
- THEN the screen shows a restarting message and no timeline rows

#### Scenario: Restart succeeded
- GIVEN the relaunch finishes
- WHEN the next frame renders
- THEN the timeline is empty, the clock is near `00:00` and no `PAUSED` or crash message is shown

#### Scenario: Restart failed
- GIVEN the relaunch failed with a locked profile
- WHEN the frame renders
- THEN the failure message and the hints for `r` and `x` are visible and the screen is still the recording screen

#### Scenario: Retry from the failure
- GIVEN the failure screen
- WHEN `r` is pressed
- THEN one new restart is requested without a confirm

#### Scenario: Discard from the failure
- GIVEN the failure screen
- WHEN `x` and then `y` are pressed
- THEN the recording is discarded and the library is shown

#### Scenario: Failure at the minimum size
- GIVEN a restart failure at 40x10
- WHEN the frame renders
- THEN the start of the message and the hints for `r` and `x` are visible and the body is not taller than the frame

### Requirement: Page crash message

When the recording reports that a page crashed, the screen MUST show a message in English that says a page crashed and suggests pausing to start over (`p`, then `r`) or stopping and saving (`s`). When the confirm or failure banner needs the rows (40x10), the crash notice yields to it. The message MUST stay until the next restart, stop or discard, and capture on the other pages continues. The recording MUST NOT leave the screen because of it.

#### Scenario: Crash message
- GIVEN a recording with a crash notice
- WHEN the frame renders
- THEN the message names the crash and suggests pausing to start over or stopping and saving (`s`)

#### Scenario: Message stays
- GIVEN a crash message on screen
- WHEN new events arrive on another page
- THEN the message is still shown and the events are listed

#### Scenario: Message cleared by a restart
- GIVEN a crash message on screen
- WHEN the restart succeeds
- THEN the message is no longer shown

#### Scenario: Crash message at the minimum size
- GIVEN a crash notice at 40x10
- WHEN the frame renders
- THEN the message and the key hints are visible

### Requirement: Restart does not leave the recording screen

Starting, succeeding or failing a restart MUST NOT navigate to the library or any other screen, MUST NOT ask for the certificate password or open the vault, and MUST NOT show the recording form again. Only the end of the run (stop, discard or the browser closing) leaves the recording screen as today.

#### Scenario: Stay on the screen
- GIVEN a recording with a certificate
- WHEN the restart is confirmed and succeeds
- THEN the screen mode is still recording and no password prompt was shown

#### Scenario: Stop after a restart
- GIVEN a recording that restarted
- WHEN `s` is pressed
- THEN the recording is saved and the library is shown as before
