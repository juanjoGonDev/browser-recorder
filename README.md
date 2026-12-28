# browser-recorder

[![CI](https://github.com/juanjoGonDev/browser-recorder/actions/workflows/ci.yml/badge.svg)](https://github.com/juanjoGonDev/browser-recorder/actions/workflows/ci.yml)
[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-blue)](LICENSE)

Record a real browser session and get a faithful, plain
[Patchright](https://www.npmjs.com/package/patchright) script back
(Patchright is a Playwright-compatible engine), managed from a terminal UI. You
click, type, scroll, drag and answer dialogs in a real Chromium-based browser
window; the app writes a `script.mjs` that replays it with the same timing, and
lets you replay, rename and delete recordings from a library. Sites that ask
for a client certificate (for example Spanish government sites that use an FNMT
certificate) work too: import the `.p12` / `.pfx` once, and browser-recorder
keeps it encrypted and offers it to the sites you list.

## Requirements

- Node.js `^22.19.0 || >=24.5.0`: 22.19 or newer on the 22.x line, or 24.5 and newer. 23.x and 24.0 to 24.4 lack the CA list API and are refused.
- [pnpm](https://pnpm.io) 10.16 or newer when running from a source checkout.
- An interactive terminal for the UI (it refuses to start through a pipe). The
  `replay` command line below works without one.
- Chromium: installed for you on first start (about 150 MB, one time) through
  Patchright. If that install fails (for example offline), the screen shows
  the installer's exit code and the manual command
  (`npm exec -y --package=patchright@1.63.0 -- patchright install chromium`). If another browser was detected
  you can still record with it; press `l` to keep using the library (list,
  rename, delete, timeline), or `enter` to retry.

On Linux, Chromium also needs system libraries. If the browser fails to launch
for missing libraries, the app prints the command and leaves running it to you:

```sh
sudo npm exec -y --package=patchright@1.63.0 -- patchright install-deps chromium
```

## Install and run

Install the published CLI globally with npm:

```sh
npm install --global browser-recorder
browser-recorder
```

For development from a source checkout, use the pinned pnpm toolchain:

```sh
pnpm install
pnpm start        # builds, then opens the terminal UI
```

Or build once and run the entry point directly:

```sh
pnpm build
node dist/main.js     # the same file the `browser-recorder` bin points to
```

## Usage

1. **New recording**: type a name and, optionally, a start URL (http or https),
   then pick a browser and a profile (see below) and, if the site needs one, a
   certificate (see [Client certificates](#client-certificates)). A browser
   window opens; use it as you normally would.
2. The timeline fills in live. Press `p` to pause (the header shows `PAUSED`,
   nothing done while paused is recorded, though an action from just before
   the pause can still land, and the clock stops), then `p` again to
   continue. If an alert or confirm is pending, `p` pauses or continues
   without answering it;
   for a prompt, use `Ctrl+P` so the key is not typed into its answer. While
   paused, `r` starts over after a `[y/N]` question; if a prompt is pending, use
   `Ctrl+R`. The browser is relaunched with the same setup and the timeline is
   empty again. If that relaunch
   fails, `r` tries again and `x` discards. Press `s` to stop and save, or `x`
   to discard. If a page crashes, a notice says so: pause and start over, or
   stop and save. Closing the browser window also saves and ends the recording.
3. **Library**: pick a recording to replay, view its timeline, rename it or
   change its browser and profile, edit its steps (see
   [Editing a recording](#editing-a-recording)), or delete it. While it reads the recordings it
   says "Loading recordings…"; "No recordings yet." appears only once the
   list came back empty.
4. A replay opens a browser, runs the script and shows each step with how far
   it drifted from the recorded time. Press `h` in the library first to replay
   with human-like pauses instead (see below); the choice is for that replay
   only and is never remembered.

Dialogs (`alert`, `confirm`, `prompt`) are answered from the recorder: press `a`
to accept, `d` to dismiss, or type the text for a prompt and press Enter. Answers
given in the browser's own dialog are recorded too. Answers received while
paused are not recorded. If an unrecorded paused action opened a dialog, its
answer remains unrecorded after resume; otherwise, an answer given after resume
is recorded.

Each dialog is stored with its number on its tab, its text and its type. A
replay answers a dialog by that number, never by the order the answers were
recorded in. A dialog with no recorded answer is asked about while you watch: in
the TUI the replay screen shows the dialog text (`a` accept, `d` dismiss, or
type the text of a prompt and press `Enter`), and `browser-recorder replay` asks
on the terminal when it has one. Without a terminal, or through the MCP server,
the replay fails and names the dialog instead of waiting. The editor asks for
the missing answer before it saves, so a recording does not keep a dialog
without one.

What is captured: clicks (any button, with modifiers), double clicks, checkbox
and radio changes, typing, selects, key presses and shortcuts, scrolling, drag
and drop, file inputs (names only), dialogs, new tabs, page closes, hovers that
open menus, and navigation (goto, redirects, reload, back, forward), including
iframes and cross-origin iframes. Locators are chosen in this order: test id,
role and name, label, placeholder, a stable id, exact text, a CSS path.

Navigations are recorded by who started them. A navigation the page itself
starts (a link, a form, a script, an automatic redirect) is a `wait-for-url`
step however long after the previous step it happens. A page-initiated reload
or navigation to the same URL is a `wait-for-url` step only when you acted since
the page's previous navigation, and is not recorded otherwise. A navigation the
browser starts (typed URL, `goto`, reload from the browser) stays a `goto` or
`reload` step. When the page gives no signal about who started a navigation,
time decides: a navigation within 1 s of an action or 1.5 s of a redirect
without a new action is a `wait-for-url` step, and any other is a `goto`.
If an action received while paused causes navigation after resume, its action
stays omitted and the destination is saved as `goto`, including a page-initiated
reload to the same URL; a browser-started reload remains `reload`.
Consecutive `wait-for-url` steps on one page merge only within one origin, so
every cross-origin hop of a login chain stays its own step.

### Editing a recording

Press `e` on a recording in the library to fix it without touching
`recording.json` by hand. Each row shows the step number, its offset from the
start, its kind, its tab, what it does to the page and a short summary.
Passwords are always shown as `••••••••`.

The navigation column tells which step reloads the page: `loads` (`goto`),
`reloads`, `back`, `forward`, `new tab`, `closes tab`, and `navigates` for a
click or key press that a later `wait-for-url` waits for. A `wait-for-url`
shows `after #N`, the step whose navigation it waits for, or `no trigger` in
yellow when no earlier step on its tab can cause one. A tab a click opens shows
`no opener` in yellow when no earlier action on its opener tab can open it. The
line under the list describes the selected step in words.

| Key                   | What it does                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `a`                   | Add any event by pasting its JSON and pressing `Enter`; `Esc` cancels. Sensitive values stay masked.                               |
| `d`                   | Delete the step. Every other step keeps its time, so the next one waits out the deleted pause.                                     |
| `m`, then `Up`/`Down` | Move the step; `Enter`, `Esc` or `m` drops it. Both swapped steps keep the pause before them.                                      |
| `e`                   | Edit the text a fill types, or the URL of a `goto` or `wait-for-url`. A password starts empty and masked; an empty one is refused. |
| `p`                   | Edit the pause before the step, in seconds (`1.5` or `1,5`, up to 3600). Every later step moves by the same amount.                |
| `i`                   | Wrap the step (and the dialog, upload or URL wait that follows it) in an `if`; see [Conditions](#conditions).                      |
| `x`                   | Unwrap the selected `if` (its then steps, then its else steps) or `repeat` (its body): they take its place.                        |
| `o`                   | Send a step inside an `if` to its other branch.                                                                                    |
| `n`                   | Open the inputs panel: `a` add, `e` / `Enter` edit, `d` delete (refused while a step uses the input), `Esc` back.                  |
| `b`                   | Bind the value of a fill or a `goto` to an input (with a date format) or a `{name}` template, or back to literal text.             |
| `f`                   | Turn a click or a fill into a `pick-first` on every match of its target; it checks for a date on or after the first date input.    |
| `l`                   | Wrap the step and its follow-ups in a `repeat` until the next step's target is visible (12 times, then fail).                      |
| `r`                   | Add a result (an `extract` or an `assert`) after the step; `e` edits a selected one. See [Results](#results).                      |
| `v`                   | Preview the selected result. It runs the earlier steps again, with their side effects; `Esc` cancels.                              |
| `u`                   | Undo the last change (up to 100; a whole move is one change).                                                                      |
| `s`                   | Save: writes `recording.json` and regenerates `script.mjs`, only if the file did not change on disk since the editor opened it.    |
| `Esc`                 | Back to the library; with unsaved changes it asks `Discard unsaved changes? [y/N]` first.                                          |

An event goes after the selected step at that tree level. Selecting an `if` or
`repeat` inserts after its whole block; an empty recording gets a new root step.

Nothing is written before `s`, and it writes to the folder the editor opened,
even when a hand-copied folder still names another slug inside. A change that
would run a step on a tab before the step that opens it, or after the one that
closes it, or that would leave a tab a click opens without that click before
it, is refused with the reason. Follow-ups such as file uploads, dialogs and
URL waits must keep their triggering action. A paste only types: its newlines
never apply a field and its letters never run a command. `q` does nothing in
the editor, and `Ctrl+C` quits without saving.

#### Conditions

An `if` step runs its then steps when its condition holds and its else steps
when it does not, so one recording copes with a page that changes between
runs. The usual case is a cookie banner that only shows on the first visit:
record the click on Accept, select it, press `i`, and save. The new `if` waits
up to 5 s for that button to be visible. A replay with the banner clicks
Accept; a replay without it marks the click `skipped` and goes on without
waiting out the recorded time of the skipped steps. A branch starts where the
steps the other branch recorded before its first step end, so it keeps its own
pauses, and `browser-recorder replay` prints a taken branch before the skipped
one.

The editor indents the steps of a branch under their `if` and writes `else`
before the first step of the else branch. Moving a grabbed step enters and
leaves branches one place at a time, an `if` moves with its branches, and an
`if` nests at most 4 deep. Deleting an `if` that holds steps asks
`Delete step N and the M steps inside it? [y/N]` first. Wrapping, unwrapping,
sending to the other branch and moving across a branch never change when a
step runs. A step that would use, after an `if`, a tab only one of its
branches opens is refused with the reason. The tab, opener and URL-wait checks
look only at the steps on the same path, never at the other branch, and a move
(`m`), a wrap or `o` that would leave a dialog, popup, file chooser or URL wait
after a different step than the one that causes it is refused too.

Press `e` on an `if` to edit its condition. Each row is one field: `Up`,
`Down` or `Tab` to change row, `Left` / `Right` to change a choice (or move the
caret in a typed field), `Ctrl+N` to add a check, `Ctrl+R` to remove the
focused one, `Enter` to apply and `Esc` to cancel. A check is one of:

| Check     | Holds when                                                                                                  |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| `element` | the target exists, is visible, hidden, enabled or disabled                                                  |
| `text`    | the target's text, input value or a named attribute contains, equals or matches a value                     |
| `url`     | the tab's URL contains, equals or matches a value                                                           |
| `count`   | the number of elements the target matches compares (`<`, `<=`, `=`, `>=`, `>`) with a number                |
| `number`  | the first number read from the target compares with a number; `1.234,50` and `1,234.50` both read as 1234.5 |
| `date`    | the day read from the target is before, on or before, on, on or after, after or between days                |

Every check can be negated, and up to 8 checks join with "all of these" or
"any of these". A date is read with the formats listed for the check
(`dd/MM/yyyy`, `MM/dd/yyyy`, `d MMMM yyyy` with English or Spanish month names,
`yyyy-MM-dd`, `iso`) and compared by calendar day; an `iso` date-time with a
zone (`2026-12-09T23:30:00-05:00`, `...Z`) counts as the local day of the
machine that replays; a date that does not exist (`2026-02-30`) or a clock field out of range is refused, and years below 100 are kept. A number may use a space, a no-break space, a narrow
no-break space, a thin space, `.` or `,` between digit groups and the Unicode
minus; a tab or a newline ends it, and the form reads the number you type by
the same rules. A day is typed as
`yyyy-MM-dd`, `today`, `+N` or `-N` days from the day of the replay, and
`between` as `a..b`, such as `today..+7`; a range that ends before it starts
(`+3..today`) is refused. `BROWSER_RECORDER_TODAY=yyyy-MM-dd` pins today for a
reproducible run; a value that is not a real day stops the replay. The window,
in seconds (0 to 60), is how long the replay keeps checking: each check holds,
fails or stays pending, so the condition is true as soon as it holds and false
when the window ends without it, and `not` a check is false as soon as the
check holds and true only when the window ends without it. A page read never
waits past the end of the window (the time left is counted after the presence check, and every read keeps a 250 ms floor, so one that starts near the end still gets 250 ms). A closed tab, a target that matches
more than one element (except for `count`), or a value that is there but
cannot be read as a number or a date stops the replay with an error instead of
choosing a branch.

A whole-number threshold is written without an exponent and reads back as it was stored. A recording whose page id is not `page<number>`, or whose step uses a tab that only one branch opens, is refused when it is loaded. A URL condition is redacted in the run log before the URL is shortened. Saving keeps the fields of `recording.json` that the loader does not read.

A recording with an `if` is saved as `schemaVersion` 3; one without stays
version 2 and byte for byte what it was. Opening a file never rewrites it.
Older releases refuse version 3 with a message instead of misreading it.

#### Picking and repeating

Two more steps live in `recording.json`; the editor shows them (as
`pick first slot buttons where ...` and `repeat until ... up to 12 times`) and
edits them: `f` and `l` create them, `e` opens a form (the locator, the check,
the action, the window and "if none" of a `pick-first`; the condition with its
maximum iterations and "if exhausted" for a `repeat`), `x` unwraps a repeat, and
a step moves into or out of a body one slot at a time (a tab, dialog, file or
repeat step cannot go inside a body, and the move says why).

- `pick-first` looks at every element its target matches, in page order, and
  acts on the first one where its check holds (`click` or `fill`). It waits up to `windowMs` for one, reads at most `maxCandidates`
  (default 100, at most 500) and re-checks the chosen one before acting. With
  `ifNone: "fail"` (default) nothing matching stops the replay with exit
  code 3; `"skip"` marks the step `skipped`.
- `repeat` runs its body (1 to 50 steps, no tab, dialog or file steps, and no
  nested repeat) until its `until` condition holds, checking first, so the body
  may run zero times. It stops after `maxIterations` (default 12, at most 100)
  and then fails with exit code 3 or, with `ifExhausted: "continue"`, warns and
  goes on. The loop takes at most 10 minutes of looking (`maxIterations` + 1 windows).
- The `some` check (`some` of the elements a target matches satisfy `where`)
  is available in `if` and `repeat` conditions; `where` accepts `element`,
  `text`, `number` and `date` checks with `not`, `all` and `any`.

A date that cannot be read on any candidate is a technical error (exit 1),
not a not-found. See [the cookbook](docs/cookbook/book-first-appointment.md)
for a complete example.

Security notes:

- A `matches` value is a regular expression run by the replay on the URL or on
  at most 2000 characters read from the page. It is refused when it is longer
  than 200 characters, does not compile with the `u` flag, or repeats a group
  that itself repeats or chooses between alternatives (`(a+)+`, `(a|a)+`,
  `(.*a){12}`), which is how a pattern takes exponential time. The replay also
  runs every pattern in an isolated context with a 100 ms limit, and a pattern
  that runs out of time stops the replay with an error.
- Targets, values and patterns are written into `script.mjs` only as string
  and number literals, and the locator is built by Patchright from that data;
  nothing in a recording is ever run as code. A recording still drives a real
  browser, so replay only recordings you trust, as you would a script.
- Condition values are stored in plaintext in `recording.json`, like
  everything else in it.

### Keys

| Where                                   | Keys                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Everywhere                              | `Ctrl+C` saves a live recording and quits                                                                                                                                                                                                                                                                                                                                                 |
| Menus and lists                         | `Up` / `Down` or `k` / `j`, `PgUp` / `PgDn`, `Enter` to open, `q` to quit                                                                                                                                                                                                                                                                                                                 |
| New recording                           | `Tab` / `Up` / `Down` switch field, `Left` / `Right` change the browser, profile or certificate, `Enter` start, `Esc` back, `Ctrl+U` clear                                                                                                                                                                                                                                                |
| Import certificate                      | `Tab` / `Up` / `Down` switch between path and password, `Enter` inspect (step 1) or save (step 2), `Esc` cancel                                                                                                                                                                                                                                                                           |
| Certificate picker (`c` in the library) | `Tab` switch between certificate and origins, `Left` / `Right` change the certificate, `Enter` save, `Esc` cancel                                                                                                                                                                                                                                                                         |
| Recording                               | `p` pause, `s` stop and save, `x` discard (then `y` / `n`); paused: `p` continue, `r` start over (then `y` / `n`), `s` save, `x` drop; after a failed restart: `r` try again, `x` discard, and `s` save when the old browser did not close and its events were kept                                                                                                                       |
| Replay dialogs                          | `a` accept, `d` dismiss, `c` cancel; prompt: type the text, `Enter` accept, `Esc` dismiss                                                                                                                                                                                                                                                                                                 |
| Recording dialogs                       | `a` accept, `d` dismiss; prompt: type the text, `Enter` accept, `Esc` dismiss; while running/paused: `p` pause/continue for non-prompts, `Ctrl+P` for prompts; while paused: `r` restart or `Ctrl+R` for prompts. `s` and `x` are unavailable until answered, except after a failed restart, whose keys stay active                                                                       |
| Replay inputs                           | `Up` / `Down` field, `Left` / `Right` change a choice, `Enter` run, `Esc` back                                                                                                                                                                                                                                                                                                            |
| Library                                 | `Enter` / `p` replay, `h` human or recorded timing, `t` timeline, `e` edit steps, `r` rename, `b` change browser, `c` certificate, `d` delete (`y` / `n`), `n` new                                                                                                                                                                                                                        |
| Certificates                            | `Up` / `Down`, `i` import, `r` rename, `d` delete (`y` / `n`), `Esc` back                                                                                                                                                                                                                                                                                                                 |
| Editor                                  | `Up` / `Down`, `PgUp` / `PgDn`, `d` delete, `m` move, `e` edit, `p` pause, `i` if, `x` unwrap, `o` other branch, `n` inputs, `b` bind, `f` pick first, `l` repeat, `r` result, `v` preview (`Esc` cancels it), `u` undo, `s` save, `Esc` back; in a field `Enter` apply, `Esc` cancel; in a condition `Tab` / `Up` / `Down` field, `Left` / `Right` change, `Ctrl+N` add, `Ctrl+R` remove |
| Editor dialog answer                    | `a` accept, `d` dismiss; prompt: type the text, `Enter` accept, `Ctrl+D` dismiss, `Esc` cancel the save                                                                                                                                                                                                                                                                                   |
| Timeline                                | `Up` / `Down`, `PgUp` / `PgDn`, `Esc` back                                                                                                                                                                                                                                                                                                                                                |
| Replay                                  | `c` or `Esc` cancel while running, `Esc` back when finished                                                                                                                                                                                                                                                                                                                               |

`NO_COLOR` turns colors off.

## Command line

Replay one saved recording without opening the UI:

```sh
browser-recorder replay <name|slug> [options]
pnpm replay <name|slug> [options]      # builds first, then the same command
```

The argument is matched against the recording's slug first, then against its
name ignoring case. No match, or a name that two recordings share, exits with
code 2 and (for a shared name) lists the slugs to choose from. Running
`browser-recorder` with no argument still opens the terminal UI, and
`browser-recorder mcp` starts the [MCP server](#mcp-server).

| Option                   | What it does                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| `-r, --random`           | Human-like pauses between steps (see below), using the default range `250-900`.                 |
| `-d, --delay <min-max>`  | The pause range in milliseconds, whole numbers, `0 <= min <= max <= 60000`; implies `--random`. |
| `--headless`             | Run without a visible browser window.                                                           |
| `--input <name>=<value>` | The value of one input (see [Inputs](#inputs)); repeat it for more.                             |
| `--input-file <path\|->` | Inputs as one JSON object, from a file or, with `-`, from standard input.                       |
| `--json`                 | Print one result envelope on stdout; everything else goes to stderr. See [Results](#results).   |
| `-h, --help`             | Print the usage and exit 0.                                                                     |
| `-v, --version`          | Print the version of `package.json` and exit 0.                                                 |

Without `-r` or `-d` the replay keeps the recorded timing, exactly as the UI
does. Options go after the recording: `pnpm replay demo -r -d 100-300`.
`pnpm` adds its own banner and an `ELIFECYCLE` line on failure; for clean output
use `pnpm -s replay demo` or `pnpm exec browser-recorder replay demo`. A negative
looking delay needs the equals form: `--delay=-5-10` (it is refused anyway).

**Output.** Each step prints one line on stdout (`[3/12] click Save button
(1.2s)`) and the run ends with `✔ <name> replayed in <s>`. Warnings, such as
falling back to the bundled Chromium or the network never going quiet before
the browser closed or a hover that could not be performed, errors and the usage after a mistake go
to stderr. A failure prints `✖ <name> failed at step <n> (<kind>): <message>`
and the last stderr lines of the script, also on stderr. Typed values, passwords
included, are never printed: a step shows what it acts on, not what it types.
Colors appear only when stdout is a terminal and never with `NO_COLOR`, on
stdout and stderr alike; a pipe gets plain text. The command never installs a browser: when Chromium is missing it prints
the manual command (`npm exec -y --package=patchright@1.63.0 -- patchright install chromium`) and exits 1.

| Exit code | Meaning                                                               |
| --------- | --------------------------------------------------------------------- |
| 0         | The replay succeeded                                                  |
| 1         | The replay failed, could not start, or the recording is invalid       |
| 2         | Usage error, recording not found or ambiguous, or an invalid input    |
| 3         | Nothing to act on: no candidate matched, or a repeat ran out of tries |
| 4         | The replay succeeded, but an `assert` was false                       |
| 130       | Interrupted with Ctrl+C (143 when the process received `SIGTERM`)     |

Ctrl+C cancels cleanly: the script closes the browser, the temporary profile is
deleted and the command prints `■ <name> cancelled` before it exits. On Windows
Ctrl+C and Ctrl+Break take the same path; the automated Ctrl+C test is skipped
there because Node cannot send `SIGINT` to a child process on that platform.

### Results

A recording can return data. An `extract` step reads a text, value, attribute,
count or existence from an element and can clean it into a number, money,
boolean or date; an `assert` step answers `true` or `false`. Each has a name.
Add them in the editor with `r`. Its preview (`v`) runs the earlier steps again
on the real site, with their side effects.

The command line prints a results block, and `--json` prints one envelope:
`resultsVersion`, `runId`, `slug`, `status`, `durationMs`, `results`, a flat
`output` map and `error` with `code`, `stepIndex` and `message`. Typed values
and URL queries are redacted. A false assertion is a successful run with exit
code 4; a required element that never appears fails with code 1.

The same envelope fields come from the MCP tools and from the local HTTP server:

```sh
browser-recorder serve --publish <slug> [--host 127.0.0.1] [--port 3030]
```

It needs a token in `BROWSER_RECORDER_SERVER_TOKEN` or
`BROWSER_RECORDER_SERVER_TOKEN_FILE`; see
[docs/local-server.md](docs/local-server.md).

### Inputs

A recording can ask for values when it is replayed. `recording.json` lists
them in `inputs`: a `name`, a `type` (`string`, `number`, `boolean` or
`date`), either `isRequired: true` or a `default`, and optional bounds
(`minLength`/`maxLength`/`options`, `min`/`max`/`isInteger`, or days for a
date). A required `string` can be `isSensitive`; only a string input can be marked
sensitive and masked, so use a string input for a secret such as a PIN. Steps refer to inputs:

- a fill types a whole input, `{ "kind": "input", "name": "from", "format": "dd/MM/yyyy" }`
  (a date in `iso`, `yyyy-MM-dd`, `dd/MM/yyyy`, `MM/dd/yyyy` or
  `d MMMM yyyy`, in `en` or `es`), or a template,
  `{ "kind": "template", "text": "{people} people from {from|d MMMM yyyy}" }`;
  `{{` and `}}` write a literal brace;
- a `goto` can be a template that writes out its origin,
  `https://clinic.example/slots?service={service}`: values are URL-encoded and
  can never move it to another site, and a sensitive input cannot be used;
- a condition compares with `{ "kind": "input", "name": "people" }`, and
  `{ "kind": "input-is-true", "name": "book" }` tests a boolean.

A whole date filled into a native `date`, `month`, `week` or `datetime-local`
field gets the value that field takes; a text field types it in the step's
format.

```sh
browser-recorder replay book-dentist --input from=+3 --input people=2
printf '{"pin":"4321"}' | browser-recorder replay bank --input-file -
```

Values from `--input-file` come first and each `--input` replaces its name; give
`--input-file` once. The file is at most 16 KiB (a UTF-8 byte order mark is
fine), as are all the resolved values together: the run reads them from one
environment variable and Windows limits the whole environment. A date is
`yyyy-MM-dd`, `today`, `+N` or `-N` days. A number is written with a dot and
no thousands separator (`1.234` is 1.234, `1,5` is refused), unlike a number
in a condition, which reads the page's locale. A sensitive input is refused
with `--input`, because every local user can read a command line: pass it in
a file or on standard input. Every problem is printed on its own line and the
command exits 2 before a browser starts. A replay with inputs prints them
first, sensitive ones masked: `inputs  from=2027-01-17  people=2  pin=•••`.
The terminal UI asks for the inputs before it replays a recording that has
any: one row per input, with its type, default and the rule it must meet, and
the first problem shown on the row until it is fixed. A sensitive input is
masked and never remembered; the other values are kept for the session only and
never written to disk. In the editor, `n` opens the inputs panel and `b` binds
the value of a fill or a `goto` to an input; a condition accepts `{name}` in a
value field, and the checks `input is true` and `some`.

A script run by hand reads its inputs from `BROWSER_RECORDER_INPUTS`, one JSON
object, and the day relative dates start from `BROWSER_RECORDER_TODAY`
(`yyyy-MM-dd`, the local day when unset). Its first lines list the inputs:

```sh
BROWSER_RECORDER_INPUTS='{"people":2}' node recordings/book-dentist/script.mjs
```

### Human timing

By default a replay waits until each step's recorded offset. In human mode it
instead waits a random delay in the range after the previous step finished: no
wait before the first step, and none before a step that only observes a
consequence (a URL change, a dialog, a file chooser or a tab opened by an
action). Pointer, wheel and typing follow the human-like input described below.
Drift is not reported in human mode, because the recorded offsets no longer
apply.

The mode is chosen at replay time and is not saved in the recording. The script
reads it from the environment, so you can also run it by hand:

| Variable                       | Value                                                         |
| ------------------------------ | ------------------------------------------------------------- |
| `BROWSER_RECORDER_TIMING`      | `recorded` (default; any other value means recorded), `human` |
| `BROWSER_RECORDER_HUMAN_DELAY` | `<min>-<max>` in milliseconds, default `250-900`              |
| `BROWSER_RECORDER_SEED`        | Optional, up to ten digits: the same seed repeats the pauses  |

### Human-like input

Every replay, in either timing mode, moves the pointer, turns the wheel and
types the way a person does, instead of jumping to the target:

- **Pointer.** Before a click, double click, check, hover, select or drag the
  pointer travels along a curved path to an inner point of the element (not
  always its centre), with an easing speed that depends on distance and size.
  Long moves may overshoot slightly and come back. The next step starts where
  the previous one ended.
- **Wheel.** A recorded scroll is sent as wheel ticks in bursts on the element
  that was scrolled, and always ends with the exact recorded position. A box
  that takes no wheel gets only the exact position.
- **Typing.** A fill clicks into the field (unless a click or Tab just focused
  it), then types one key at a time with a skewed rhythm, short bursts and
  longer pauses after spaces and punctuation. The field always ends with the
  exact recorded value. A field that the page removes, or leaves by navigating,
  once the last key went in (a one-time code that submits itself) counts as
  filled, as it does for a plain fill. A line break is pressed as Shift+Enter in a textarea or
  a contenteditable and left to the closing fill in a single-line input, where
  the same chord would submit the form.

In recorded mode the approach, the wheel and the typing happen inside the time
the person had before the step, so the step still lands on its recorded offset;
only a drag's carry runs after the step starts, bounded by the next step. When
the gap is too short for a motion the action runs at once, as before, and a
target that is not on the page yet never delays the step. In human mode the motion is
part of the step. All of it is best effort: if a motion cannot run, the same
strict action as always runs, so a replay never fails because of it. The same
seed repeats the same motion. It works the same headless: it sends real input
events and opens no window. A replay clears `DEBUG` and `DEBUG_FILE` for the
script, because the engine's debug log would print every typed key.

The tuning constants live in the generated runtime
(`src/script-generation/domain/`): `MOVE_MIN_MS` and `MOVE_MAX_MS` (pointer
duration), `OVERSHOOT_MIN_DISTANCE_PX` (shortest move that may overshoot),
`WHEEL_NOTCH_PX` and `WHEEL_MAX_TICKS` (minimum wheel tick size, which grows on
long scrolls, and maximum tick count),
`KEY_MIN_MS` (shortest key gap before the burst speed-up, so the floor is 30 ms
for a plan that is not compressed; recorded mode compresses a plan to fit the
recorded window and can go lower), `MOVE_FLOOR_MS` and `KEY_FLOOR_MS` (below these
the motion is skipped) and `LEAD_END_MARGIN_MS` (how long before the offset the
motion ends).

## MCP server

`browser-recorder mcp` lets an AI client such as Claude Code list, describe,
read, inspect and replay your recordings through the [Model Context
Protocol](https://modelcontextprotocol.io). It speaks MCP over stdio only:
the client starts it, stdout carries protocol messages and nothing else, and
it exits with code 0 once the client closes stdin. There is no network
listener. The Edit permission also opens the tools that change a recording.

| Tool                        | Permission    | What it returns                                                                                                                                                  |
| --------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_recordings`           | Read          | Slug, name, step count and creation time of every recording                                                                                                      |
| `describe_recording`        | Read          | Start address (origin and path), up to 500 steps with kind, target, place in an if or a repeat and condition, and the inputs with a JSON Schema and result names |
| `get_last_run`              | Read          | The outcome of the newest saved run: status, failed step, error message and run folder                                                                           |
| `get_editing_guide`         | Read          | A guide to the recording model: every step kind with an example, inputs, pick-first, repeat, masked placeholders and locator practice                            |
| `replay_recording`          | Replay        | Runs one replay and waits for it: status, inputs used (text masked), step counts, skipped steps, results and the error code for a failure                        |
| `clone_recording`           | Edit          | Creates a separate copy and returns only its slug, name and step count                                                                                           |
| `start_managed_replay`      | Replay        | Starts a visible, human-paced replay with guarded retries; pauses on a match for human review                                                                    |
| `get_managed_replay_status` | Replay        | Returns the managed session state, paused step and step counts                                                                                                   |
| `continue_managed_replay`   | Replay        | Continues the remaining recorded steps of a paused session                                                                                                       |
| `cancel_managed_replay`     | Replay        | Stops the session and waits for its temporary browser profile to be released                                                                                     |
| `get_recording`             | Edit          | The whole step tree of a recording with a `revision`; passwords, sensitive inputs and URL queries become `{ "masked": ... }` placeholders                        |
| `inspect_page`              | Edit + Replay | Runs headless up to, not including, one step and reads the page there: accessibility snapshot, candidate elements with locators, groups of siblings              |
| `validate_recording`        | Edit          | Checks a proposed step tree and inputs against a `revision`, writing nothing: `isValid`, problems with their field path, warnings and a diff                     |
| `update_recording`          | Edit          | Writes a proposed step tree and inputs (after the same check), keeps the previous version in the history and returns the new `revision`                          |
| `undo_last_change`          | Edit          | Puts back the version before this client's newest change, when nobody changed the recording since                                                                |

`replay_recording` takes `recording` (name or slug, matched as the command line
does), `headless` (default `false`), `timing` (`recorded`, the default, or
`human`) and `inputs`. One replay or inspection runs at a time per server
process, and each client starts its own server, so two clients can run at once;
a client that cancels the call cancels the run, and the profile copy is deleted
before the answer. A managed replay keeps its visible browser and profile while
paused; no other replay or inspection starts in that process until the profile
is released. See [Managed replay and human handoff](docs/mcp-managed-replay.md)
for a guarded-loop recipe and its safety limits.

**Inputs.** A recording can declare inputs (see the editor). `describe_recording`
lists them and a JSON Schema of the `inputs` object; the client passes values by
name, `replay_recording` resolves them like the command line does (defaults,
`today`, `+N` and `-N` days) and an invalid value is a tool error before any
browser starts. A sensitive input never shows its default, its options or its
value in a result, and text inputs come back masked.

**Inspection.** `inspect_page` takes `recording`, `stopBefore` (a step number,
counted from 0 as `describe_recording` shows it), `inputs`, `timing` and an
optional `scope` locator (data, never code). The steps before `stopBefore`
really run on the site, so grant it like Replay; the step itself never runs,
the browser is always headless, and the call leaves no run folder, so
`get_last_run` is unchanged. The result says whether the page was reached; when
it was not it says why (`skipped`, `failed`, `cancelled` or `never-ran`).
What the page shows is cut: a 16 KiB snapshot of at most 400 lines, 50 candidates
and 20 groups.

**Editing.** A client reads a recording with `get_recording`, then sends the
whole tree back: `events` and `inputs`, plus the `revision` it read. Nothing
else changes (name, start address, browser, certificate). `validate_recording`
and `update_recording` check it strictly: only the fields of each step kind,
`http` and `https` addresses, a page that exists, text in every locator, and the
same limits the loader enforces. At most 20 problems are listed, one per step.
A `revision` that no longer matches the file is refused as stale and the answer
carries the current one: read the recording again and redo the change. Writes
from the TUI, a client and another process take turns through a lock file in the
recording's folder, so none overwrites another's save.

A `{ "masked": ... }` placeholder sent back whole, where it stood, keeps the
stored value; the client never receives it. A placeholder moved to a step on
another site, put inside a template or a condition, or invented is refused; one
that is no longer used is a warning. Every update writes the previous version to
`history/` in the recording's folder (the newest 20 are kept) with the client,
a short note and a diff in which sensitive values are masked. `undo_last_change`
undoes only that client's newest change and only if the recording was not
changed since.

**Changes view.** In the MCP screen press `h` to list the changes to every
recording, newest first: time, client, recording, `update`, `undo` or `restore`
and how many steps changed. `Enter` shows the diff of one change and `r` (after a
y/n prompt) puts back the version before it: the owner can restore any version,
whatever the client did since. The restore is itself a change in the list.

**Permissions.** A client is known by the name it announces when it connects.
The first time, it is added as _pending_ and every call is denied with a
message that tells you what to do. Open `browser-recorder`, choose **MCP** in
the main menu and pick the client:

| Key   | Action                                                        |
| ----- | ------------------------------------------------------------- |
| `r`   | Turn the Read permission on or off                            |
| `p`   | Turn the Replay permission on or off                          |
| `e`   | Turn the Edit permission on (after a y/n prompt) or off       |
| `x`   | Revoke: every permission off, every call denied               |
| `f`   | Forget the client after a y/n prompt; it is pending next time |
| `c`   | Show the connect instructions                                 |
| `h`   | List the changes made to recordings, and restore one          |
| `Esc` | Back to the main menu                                         |

Any switch also allows a pending or revoked client. A change applies to the
client's next call, without restarting it. The screen also lists the recent
calls: time, client, tool, outcome (`ok`, `denied`, `error`) and a fixed
summary such as a recording's slug or a run outcome, never the arguments a
client sent.

**Connecting.** The `c` key shows the exact command for this installation, for
example:

```sh
claude mcp add --scope user browser-recorder -- '/usr/local/bin/node' '/path/to/browser-recorder/dist/main.js' mcp
```

and the `mcpServers` JSON entry most other clients read. Both point at this
copy of the package: moving or reinstalling it changes the paths.

**Files.** Grants live in `mcp/clients.json` and the activity in
`mcp/activity.jsonl`, both in the app data folder (see [Browsers and
profiles](#browsers-and-profiles)). The activity file keeps the newest 200
entries once it passes 128 KiB. A grants file that cannot be understood is
moved aside to `mcp/clients.json.damaged-<time>` before a new one is written;
one written by a newer version is left alone, and every call is denied until
browser-recorder is updated.

## Client certificates

Some sites authenticate you with a personal certificate instead of a password.
browser-recorder stores that certificate once and offers it to the sites you
choose, when recording and when replaying.

**Quick path**

1. Main menu, **Certificates**, press `i`.
2. Type or drag the `.p12` / `.pfx` file onto the terminal (the pasted path is
   cleaned up: quotes, `\ ` escapes and a leading `~` are understood) and type its
   password. Press `Enter`.
3. Check the certificate shown, edit the label if you like, press `Enter`.
4. Pick it when you create a recording, or press `c` on a recording in the
   library to assign it later.

### Importing

Import has two steps so a wrong password never costs you a label:

| Step | You see                                                                                     | Failures stay here                                                                                |
| ---- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1    | Path and password (the password is masked and cleared as soon as the file is inspected).    | Wrong password, not a certificate, unsupported encryption, missing or unreadable file, duplicate. |
| 2    | The common name, the expiry and the status, read-only, and a label suggested from the name. | A label that is empty, too long or already taken.                                                 |

`Esc` at either step throws the pending import away. The suggested label is
built from the given name and surname when the certificate has them, otherwise
from the common name or the organization, never from a national identity
number.
You can rename a certificate at any time with `r`, whatever its status.
Deleting one asks first and says how many recordings use it.

Statuses: **valid**, **expiring soon** (30 days or fewer left) and **expired**.
An expired certificate can be listed, renamed and deleted, but it cannot be
assigned or used: import the renewed one instead.

### Using a certificate

- **New recording**: the form has an optional certificate field (default "No
  certificate") and an origins field, prefilled with the start URL's https
  origin.
- **Library**: `c` opens the same picker for a saved recording. Choose "No
  certificate" to remove it. The row shows the certificate label and a warning
  when it is missing or expired.
- **Origins**: the certificate is offered only to the https origins you list
  (`https://sede.example.gob.es`, separated by commas or spaces; paths are
  dropped). It is offered to every listed origin. When a recording is saved, the
  origins the session actually visited are added to the list.
- **Replay**: the TUI and `browser-recorder replay` unlock the certificate before
  anything opens. If that fails, nothing launches and the message says why. A
  certificate with 30 days or fewer left only prints a warning (one line on
  stderr for the command).

> **Shared machines.** While a certificate is in use, the engine runs an
> unauthenticated SOCKS5 proxy on `127.0.0.1` for as long as the browser is
> open, and any local process or account can use it to reach the listed sites
> with your certificate. Do not use certificates on shared or multi-user
> machines. See [SECURITY.md](SECURITY.md).

A recording stores only the certificate's id and its origins in
`recording.json`. The label, the subject, the password and the key never leave
the vault.

### When a site asks for a certificate you did not set

If you record without a certificate and a site requires one, the page simply
fails to load. browser-recorder watches for that while it records: every failed
request in the whole browser (pages, popups and subresources) that Chromium
reports as a missing client certificate adds the site's https origin to a list.
After the recording is saved, the Library shows a notice naming those origins,
for example:

> https://secure.example.test asked for a client certificate. Import one under
> Certificates, then assign it with c in the Library.

Once a frame has drawn the notice, the next key closes it and still does its
normal job. A notice that no frame has drawn yet (the terminal was too small)
is kept: any key leaves it in place, even a key that leaves the Library such
as Esc, and the next time the Library is drawn it shows the notice. On a small
terminal the notice takes the fullest of these forms that fits: the whole
notice; the origins cut with `…` and the whole advice; the advice alone; one
line that points to Certificates, such as
`Certificate requested: see Certificates.` The other recording rows give way
first, then the origins, then the column header and the position, and only then
does the advice shrink to one line. The selected recording always stays
visible, and so do "No recordings yet." and its hint in an empty Library
whenever they fit. When listing the recordings failed, the empty Library shows
the error instead of "No recordings yet." and its hint, and the entries already
shown are kept. An error stays whole unless the frame cannot hold it beside
the selected recording; then its first rows stay and the last one ends with
`…`. When the error and what must stay (the selected recording, or the empty
Library's message and hint) fill the frame, such as the vault error at 40x10,
the notice is not drawn yet; it waits until a frame can draw it, and only a
key pressed after that closes it. Nothing is shown
after a failed save or a discard.

- **Saved field**: `recording.json` gets an optional `certificateRequests` list
  of origins only (no labels, credentials or keys). It is left out when empty,
  so a recording without requests is byte-identical to one saved before. Origins
  your certificate already covers are not listed, and at most 32 are kept. The
  field never changes the generated script and the Library rows show no marker.
- **`c` prefill**: the origins field starts with the requested origins, then the
  origins the recording visited. A recording that already has a certificate
  starts with its stored origins, then any requested origin not already there.
  Nothing is saved until you press `Enter`.
- **Limits**: only a required client certificate is detected; a site that asks
  for one optionally stays silent, and so does a server that resets the
  connection instead of sending the TLS client-certificate alert. Headed mode and Brave may show an OS
  certificate picker instead of failing, so detection is best effort there.
  Failures from service workers are assumed to be reported but are not covered
  by a test.
- **Incomplete server chains**: when the intermediate cannot be completed (no
  AIA link, an unreachable or untrusted issuer), Patchright shows a 503 page
  instead of failing, so the replay still reports success even though the
  site was not reached. Check the page, or fix the trust (see
  [SECURITY.md](SECURITY.md)), when a certificate site shows an error page.
- **Proxies**: the chain probe and the issuer fetcher connect directly and
  ignore `HTTPS_PROXY` and `NO_PROXY`. Behind a proxy that blocks direct
  connections a certificate launch waits for the probe timeout and incomplete
  chains cannot be completed. Proxy support is not implemented.

### Where it is stored

| What                | Where                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| Encrypted vault     | `<app-data>/certificates/vault.json` (mode 0600, folder 0700), AES-256-GCM, one file                      |
| Vault key (macOS)   | The login keychain, through `/usr/bin/security`                                                           |
| Vault key (Windows) | Wrapped with DPAPI for your user, in `<app-data>/certificates/master-key.dpapi`                           |
| Vault key (Linux)   | Secret Service, through `secret-tool` (install `libsecret-tools` and run a keyring such as GNOME Keyring) |

`<app-data>` is the folder described in [Browsers and profiles](#browsers-and-profiles).
The whole vault is encrypted, subjects included, so a Spanish certificate's
name and national identity number are not readable on disk.

### Old certificates (FNMT) and the legacy provider

Certificates issued years ago, including many FNMT ones, use RC2 or 3DES
encryption that modern OpenSSL only opens with its legacy provider. The
terminal UI therefore restarts itself once, with `--openssl-legacy-provider`,
when it starts; you will not notice. The `replay` command never restarts
itself: the replay script that opens such a certificate is started with the
flag. On a Node.js built against an OpenSSL older than 3, which needs no legacy
provider, the flag is never passed: the terminal UI does not restart, and the
certificate inspector and the certificate replays run without it. If your
Node.js build has no legacy provider, importing or using these certificates
fails with a message asking you to re-export the file with AES-256
(OpenSSL 3 reads the old file with `-legacy` and exports a new one with its
defaults).

### Troubleshooting

| Message (shortened)                                                             | What to do                                                                          |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| The password does not open this certificate.                                    | Retype the password; it is the one set when the file was exported.                  |
| This file is not a .p12/.pfx certificate...                                     | Pick the file that contains the private key, not a `.cer` or `.crt`.                |
| This certificate uses an encryption this Node.js cannot read.                   | Re-export it with AES-256, or use a Node.js build with the legacy provider.         |
| The macOS keychain could not be unlocked...                                     | Unlock the login keychain and try again.                                            |
| No Secret Service is available...                                               | Install `libsecret-tools` and run a keyring such as GNOME Keyring.                  |
| The vault key is gone from the ... / The certificate vault cannot be decrypted. | Delete the `certificates` folder shown (`~` is home) and import again.              |
| The certificate "..." expired on ...                                            | Import the renewed certificate and assign it with `c` in the library.               |
| The certificate assigned to "..." is no longer in the vault.                    | Assign another one with `c` in the library.                                         |
| The certificate "..." needs the OpenSSL legacy provider...                      | The label is cut to 28 characters (ending in `…`); re-export the file with AES-256. |
| Recording with a certificate is refused while DEBUG is set...                   | Rare, the TUI clears `DEBUG` itself. Start again without `DEBUG`.                   |
| Permission denied reading ~/... / No file at ~/...                              | Check the path you typed and that your user can read the file.                      |

Running an assigned `script.mjs` by hand: it waits for the certificate on its
standard input and refuses to start without it (the message is
"browser-recorder did not hand over the client certificate."). Replay it through
the app instead. When a certificate is used, the app also trusts the operating
system's certificate store and completes a server chain whose intermediate is
missing (it follows the certificate's AIA link, with limits). `NODE_EXTRA_CA_CERTS`
is needed only for an authority that is in neither Node's list nor the operating
system's store (see [SECURITY.md](SECURITY.md)).

## Browsers and profiles

The browser picker lists the bundled Chromium first (it ships with the tool and
is installed on first start), then the installed browsers in this order: Brave,
Chrome, Edge, Chromium, Vivaldi and Opera. The bundled Chromium with a managed
profile is preselected; when its install fails, the first installed browser is
preselected instead. Firefox and Safari are not supported: the
recorder drives Chromium-based browsers only.

Each recording remembers its browser and profile mode, and a replay uses the
same ones. If that browser is gone, the replay runs on the bundled Chromium and
shows a warning that names the missing browser.

To move a saved recording to another browser or profile, select it in the
library and press `b`. The same browser and profile fields as the new recording
form appear, preselected on the current choice (when that browser is no longer detected, on
the first option: the bundled Chromium, or the first installed browser when the
bundled install failed); `Left` / `Right` change a field, `Enter` saves
and `Esc` cancels. Only the browser, the profile mode and the profile change:
the name, the start URL and the steps stay as recorded. The browser is changed in
the terminal UI only, there is no command line option for it.

| Profile           | What it is                                                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| Managed           | One profile per browser that this tool owns and keeps between recordings and replays: log in once and stay logged in. |
| Copy of a profile | A snapshot of one of the browser's own profiles (`Default`, `Profile 2`, ...), made on every launch.                  |
| Ephemeral         | An empty profile that is deleted when the session ends.                                                               |

Managed, copied and ephemeral profiles live under the tool's own app-data
folder (`~/Library/Application Support/browser-recorder` on macOS,
`%LOCALAPPDATA%\browser-recorder` on Windows, `$XDG_DATA_HOME/browser-recorder`
or `~/.local/share/browser-recorder` on Linux), never next to your browser's
own data.

### Copy of a real profile, explained honestly

- If the operating system refuses to let the recorder read the profile, the
  replay stops with a permission message instead of "could not be found". On
  macOS it reads "macOS blocked reading the Brave profile. Give your terminal
  app Full Disk Access in System Settings › Privacy & Security, then restart the
  terminal and try again." (Brave is replaced by the browser in use.) On the
  other systems it says the profile cannot be read: permission denied, and to
  check that your user can read it. The message never contains a path, in the
  terminal UI and on stderr of `browser-recorder replay` (exit code 1). The
  recorder never changes system settings for you.

- It **copies the profile on every launch** into a fresh private folder and
  deletes the copy afterwards. It never modifies the original: the copy opens
  files read-only, and a test checks that the source stays byte for byte the
  same. Close the browser first when you can; if it is running, the snapshot
  may miss its latest changes and the screen says so.
- Why a copy and not the profile itself: since Chrome 136 a browser refuses to
  expose remote debugging on its default profile directory, and two browsers
  cannot share one profile folder anyway.
- A copy keeps your logins only if the browser can decrypt the cookies again.
  On macOS the browser reads its key from the keychain, so the system may ask
  for permission the first time. On Windows, Chrome, Brave and Edge protect new
  cookies with app-bound encryption that only the original install can open:
  the recorder warns before launching, and the copy probably will not be logged
  in.
- Opera keeps its profile directly in its data folder, so copying a profile is
  not offered for it; use managed or ephemeral.
- A profile that another browser process holds cannot be launched twice: the
  recorder shows an error naming the browser instead of hanging.

## Where things are stored

```
recordings/<slug>/recording.json   the recorded events (source of truth); an assigned certificate adds only its id and origins, and sites that asked for one add an optional `certificateRequests` list of origins
recordings/<slug>/script.mjs       the generated Patchright script
recordings/<slug>/files/           files for file inputs, picked by name
recordings/<slug>/runs/<time>/     the log of one replay (`run.json`, plus `page-<tab>.png` and `.html` when it failed); the newest 10 are kept
```

`script.mjs` is plain ESM that imports only `patchright`. The replay passes it
the browser through four environment variables
(`BROWSER_RECORDER_EXECUTABLE_PATH`, `BROWSER_RECORDER_USER_DATA_DIR`,
`BROWSER_RECORDER_BROWSER_ARGS`, `BROWSER_RECORDER_REAL_KEYCHAIN`); run on its
own it uses the bundled Chromium on a temporary profile. A script written by an
older version is regenerated before every replay. It prints
`::step <index> <ms>` before each step, `::done <ms>` at the end and
`::error ...` on failure. Before closing the browser on success it waits until
the network is quiet (no request in flight for 500 ms, at most 5 s) and prints
`::warn "..."` when it gave up at the cap; the warning counts the requests
still in flight and never lists URLs. Hovers are best effort: one that cannot be
performed within 2 s (covered by a modal, missing, hidden) prints
`::warn "Skipped the hover of step <n>: ..."` with the first line of the reason
only, and the replay goes on; every other step stays strict. While recording, a
page change caused by a click or key press in the 400 ms before is not blamed on
the element under the pointer. A step that follows a click waiting for a
page change waits for a NEW navigation, even to the same URL. Each recorded
cross-origin hop must recur on replay, or its step fails after 30 s, naming the
step. All of it is
tracked from Node through Patchright events, never with code in the page. In the default recorded mode it sleeps until each
step's recorded offset, so a slow step does not shift the ones after it; see
Human timing for the other mode. Run one yourself with
`node recordings/<slug>/script.mjs`; set `BROWSER_RECORDER_HEADLESS=1` to run
without a window.

## Run log

Every replay, from the UI or the command line, writes a log to
`recordings/<slug>/runs/<UTC time>/run.json` (schema version 1): the outcome,
the browser, the timing mode, one entry per recorded step (`passed`, `failed`,
`interrupted` or `not-run`), the page navigations (at most 200) and the
requests that failed or answered with status 400 or more (at most 100).
Addresses are reduced to origin and path: the query, fragment and credentials are
dropped from the addresses the replay records. An address quoted in free text can keep
them in a few forms (see Known limitations below).
A step records what it acts on, never what it types. Typed values of 4 or more
characters are blanked in every free-text field (the error message, warnings,
the output tail): each line of a multi-line value on its own, as typed and
without the whitespace around it, also percent-encoded and in the form a
browser writes into a path. Shorter ones are not, because blanking them would
also erase ordinary words and digits, so a short value (a PIN, say) may appear
if an error message quotes it. Values and text are compared after Unicode
compatibility normalization (NFKC) and full case folding, so `Straße` matches
`STRASSE`, `ﬀ` matches `ff`, and `İ`, `I` and `i` are one letter; a backslash
counts as a slash, as a URL parser reads it.

Every address, in free text or in an address field (a step's address,
navigations, requests, the block), is rebuilt piece by piece from what a URL
parser makes of it: the scheme, each host label, the port and each path
segment. A step's address and an address quoted in a message arrive whole;
the replay script prints navigations, requests and the block already reduced,
and the rule does not depend on which. A piece is kept only if it shares no
run of 4 characters with a typed value, compared as written and as a browser
shows it (percent escapes and punycode decoded); a run may cross into the next
piece or into the 3 characters of text around the address. Any other piece is
`[redacted]`. An address whose scheme shares such a run, that does not parse,
that is longer than 4,096 characters, or whose run touches no piece at all is
`[url]`, and so is everything after an address nested in a path. The usual
rewrites a browser makes to a value (a trimmed space, a dropped default port, a
lower-cased or punycode host, a resolved `..`) are covered; a few rare ones are
not (see Known limitations below).
The price is that more than the value is blanked: a typed e-mail
`ana@example.com` blanks the `example` label and the `com` of every `.com`
address in the log, and a search for `red running shoes` blanks a path segment
`running`. A step on another tab keeps its tag (`[page2] `), read together with
its address.

A marker can stand next to kept text and spell something a typed value also
spells: with the values `SECRET` and `]abcd`, `x SECRETabcd` becomes
`x [redacted]abcd`. The characters next to the marker are not where the value
was; blanking such matches would also blank ordinary text after every marker.

The work has a budget of 4 million units (each character of a typed value's
forms and of its indexed runs, each character of the text to clean read twice,
an address also as percent-encoded, plus a fixed amount per text and per
address), counted before any of it is done. Past it the log keeps its
structured fields (outcome, step indexes, kinds and statuses, timings, counts,
HTTP statuses and methods, request failure codes, the block's vendor and support
ID, evidence file names) and replaces the free-text and address fields with
`[withheld]` (a step's page tag, such as `[page2] `, is the exception), so a very
large paste cannot leak. The budget does not strictly bound the time: typical
logs build in a fraction of a second, but a few adversarial inputs cost more
than their units suggest (see Known limitations below).

**Known limitations of the run-log redaction.** The redaction is best effort and
has open gaps, tracked as follow-ups of the `review4-redaction` change: some
unusual Unicode in a host (default-ignorable code points, ideographic dots), a
combining mark next to a value, a `+` read as a space, double percent-encoding,
free-text URLs written without `//`, and percent-encoded or slashless nested
URLs can keep part of a typed value; and a very long run of combining marks or a
punycode label costs more time than the budget implies. Treat `run.json` as
sensitive, as the evidence files are, and do not share it.

A replay that fails keeps evidence too: a screenshot and the page HTML of each
open tab (at most 8 tabs, HTML cut at 2 MiB), saved next to `run.json`. They
are taken over the DevTools protocol only, so the replay still runs no code in
the page. After a failure the command line prints `Run log: <folder>` on
stderr; a successful replay prints nothing about it, and the UI shows the
folder on every finished replay (on a small terminal it keeps the failure and
shortens the folder to its end, `…/runs/<UTC time>`, and to the bare
`…/<UTC time>` below 44 columns). The newest 10 runs of a recording are kept and
older folders are deleted; moving or deleting a recording takes its runs along.
Quitting the UI, `SIGINT`, `SIGTERM`, `SIGHUP` (closing the terminal) or a crash
during a replay cancels it and still writes `run.json` before the process exits;
the exit code is 0 for quitting the UI, and 130, 143, 129 and 1 for the other
four respectively. `SIGKILL` cannot be handled
and leaves no log. If the log cannot be built,
the replay reports that the run log could not be saved, and old runs are still
pruned.

When a site refuses the replay, the log has a `block` entry: the status, the
vendor when the page names one (F5, Cloudflare, Akamai, Imperva) and the
support ID the page shows, so you can quote it to whoever runs the site. A
block is reported as a failed replay; it is detected by reading the answer of
the page, never by working around it.

## Recordings are plaintext

Typed values, including passwords, are stored as typed in `recording.json` and
`script.mjs`. Password fields are only flagged, never masked in the files.
`recordings/` is git-ignored: never commit, paste or log its contents. See
[SECURITY.md](SECURITY.md).

## Development

```sh
pnpm quality         # typecheck, lint, format, dead code, dependency rules, tests
pnpm test:coverage   # tests with coverage thresholds
pnpm build           # tsc plus the bundled in-page capture script
```

Every test and probe runs headless: nothing opens a browser window. A test that
genuinely needs a headed browser is skipped unless
`BROWSER_RECORDER_HEADED_TESTS=1` is set. The tests never read or write your
real browser profiles or app-data folders: they run on an isolated home.

Tests that use your operating system's real keystore are opt-in too, and never
run in CI: `BROWSER_RECORDER_REAL_KEYSTORE_TESTS=1 pnpm test` stores and removes
one throwaway entry in the macOS keychain, DPAPI or Secret Service.

Tests that launch your installed browser are opt-in, because they depend on
what is installed on the machine:

```sh
BROWSER_RECORDER_REAL_BROWSER_TESTS=1 pnpm test
```

They copy only from the made-up profiles under `tests/fixtures/profiles` (a
test asserts that), launch the detected browser headless and check that the
fixture stays unchanged. On macOS they may trigger a keychain prompt, because
a copy of a profile uses the real keychain. Set
`BROWSER_RECORDER_REAL_BROWSER_PATH` to point them at a browser that is not
in the catalogue. The layout and the working agreements are in
[AGENTS.md](AGENTS.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately, as
described in [SECURITY.md](SECURITY.md).

## License

browser-recorder is source-available under the
[PolyForm Noncommercial License 1.0.0](LICENSE). It is free to use, modify and
share for non-commercial purposes. Commercial use requires permission from the
author: contact the owner through
[GitHub](https://github.com/juanjoGonDev). This is not an OSI-approved open
source license (it is not an OSI open-source license), so the software is
source-available rather than open source.
