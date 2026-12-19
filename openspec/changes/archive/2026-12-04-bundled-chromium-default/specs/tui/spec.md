# Delta for tui

## MODIFIED Requirements

### Requirement: Create flow

Creating MUST prompt for name (required), start URL (optional, validated as http/https), browser and profile mode, then start recording. The browser picker MUST list bundled Chromium first, then the detected installed browsers. Mode `copy-of-real` MUST additionally prompt for a profile from `Local State`. The default MUST be bundled Chromium with `managed`; when bundled Chromium is unavailable (its install failed), the default MUST be the first detected installed browser with `managed`.
(Previously: bundled listed last; default was the first detected browser with `managed`)

#### Scenario: Invalid URL
- GIVEN the user enters `ftp://x`
- WHEN confirming
- THEN an inline error is shown and recording does not start

#### Scenario: Empty URL
- GIVEN name "Demo" and empty URL
- WHEN confirmed
- THEN recording starts with a blank page

#### Scenario: Pickers
- GIVEN Brave and Chrome are detected
- WHEN the user picks Brave and `copy-of-real`, then `Profile 2`
- THEN recording starts with those values

#### Scenario: Bundled is the default
- GIVEN Brave and Chrome are detected and bundled Chromium is available
- WHEN the create form opens
- THEN the picker lists bundled Chromium, Brave, Chrome in that order, bundled Chromium is preselected and the profile mode is `managed`

#### Scenario: Installed browser stays selectable
- GIVEN Brave is detected and bundled Chromium is preselected
- WHEN the user moves to Brave and confirms
- THEN recording starts with `brave` and the chosen mode

#### Scenario: Only bundled
- GIVEN no other browser is detected
- WHEN the picker renders
- THEN only bundled Chromium is offered and preselected

#### Scenario: Bundled unavailable
- GIVEN Brave is detected and the bundled install failed so bundled Chromium is not offered
- WHEN the create form opens
- THEN Brave is preselected with `managed`

### Requirement: Change browser action

The library screen MUST bind key `b` to change the selected recording's browser. It MUST open the same browser and profile fields as the create form, preselected on the recording's current choice (the first option, which is bundled Chromium when available, if the current browser is no longer detected). Enter MUST save through `changeBrowser`; Esc MUST cancel without changes. Key hints MUST list `b`. With an empty library `b` MUST do nothing.
(Previously: "first option" was the first detected installed browser, with bundled last)

#### Scenario: Preselected and saved
- GIVEN a recording on `chrome` and `brave` detected
- WHEN `b` is pressed, `brave` is picked and Enter is pressed
- THEN the recording is saved with `brave` and the library shows it

#### Scenario: Cancel
- GIVEN the change form is open
- WHEN Esc is pressed
- THEN the recording is unchanged

#### Scenario: Current browser missing
- GIVEN a recording on a browser no longer detected, bundled Chromium available and other browsers detected
- WHEN `b` is pressed
- THEN the first option, bundled Chromium, is preselected

#### Scenario: Current browser missing and bundled unavailable
- GIVEN a recording on a browser no longer detected and bundled Chromium not offered
- WHEN `b` is pressed
- THEN the first detected installed browser is preselected

#### Scenario: Copy-of-real profile
- GIVEN `copy-of-real` is chosen
- WHEN the form is shown
- THEN a profile picker from `Local State` appears, preselected on the current profile when present

#### Scenario: Empty library
- GIVEN no recordings
- WHEN `b` is pressed
- THEN nothing happens
