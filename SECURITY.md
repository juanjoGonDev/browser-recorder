# Security Policy

## Supported versions

| Version                | Supported |
| ---------------------- | --------- |
| Latest release (`0.x`) | Yes       |
| Older releases         | No        |

Only the latest release receives security fixes. Update to it before
reporting.

## Reporting a vulnerability

Please do not open a public issue. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/juanjoGonDev/browser-recorder/security/advisories/new).

Include the browser-recorder version, your OS and Node.js version, the steps to
reproduce, and the impact you observed. You will get a reply within 7 days.
Once a fix is released, the advisory is published with credit to you unless you
prefer otherwise.

## Scope

In scope: code execution through generated scripts, leaking recorded values
outside the local `recordings/` folder, privilege escalation, and unsafe
handling of untrusted pages or recordings. Recordings are plaintext by design
(see below): that alone is documented behavior, not a vulnerability, but a way
to leak them unexpectedly is. Out of scope: vulnerabilities in Chromium or
Patchright themselves (report those upstream) and issues that need an already
compromised local machine.

## What to know about the data it handles

Client certificates have their own section, [Client certificates and the
vault](#client-certificates-and-the-vault), below.

- **Recordings are plaintext.** Everything typed during a session, including
  passwords, is stored as typed in `recordings/<slug>/recording.json` and in the
  generated `script.mjs`. Password fields are only flagged (`isSensitive`), not
  masked in the file; the terminal UI never shows their value. `recordings/` is
  git-ignored. Do not commit, share or paste its contents, and delete a
  recording once it has served its purpose.
- **Inputs travel in the environment, never in argv.** A replay hands its
  input values to the script in `BROWSER_RECORDER_INPUTS`, which only the same
  user can read: the same boundary as the plaintext `recording.json`. The app
  always sets it, so a value left in your shell never reaches a run. A
  sensitive input given with `--input` is refused, because every local user
  can read a command line: pass it with `--input-file` or on standard input.
  Values are data in the script, never source code. A URL template must write
  out its origin, which is checked again once the values are in, and a
  sensitive input cannot be put in a URL. The run log lists text inputs as
  `•••` and redacts them wherever the run printed them. The terminal UI asks for
  inputs in a prompt that masks a sensitive one and never remembers it; the
  other values are kept in memory for the session and never written to disk.
  The editor refuses to turn a password fill into a `pick-first`, so a secret
  never moves into a step that stores its value in the clear.
- **Dialog text is page-controlled.** `recording.json` keeps the message of
  every dialog, and the replay prints it while asking for an answer. It is
  cleaned of terminal control characters wherever the terminal UI or the
  command line shows it, and cut at 200 characters in the script's error. A
  prompt's own answer is stored like any typed value and is never shown in a
  step description.
- **Replay runs generated code.** A replay is `node recordings/<slug>/script.mjs`.
  Every recorded value reaches that file through `JSON.stringify`, so a hostile
  page cannot inject code into it, but treat a `recordings/` folder from someone
  else like any other script before running it.
- **Nothing runs in the recorded page's own context.** The capture script runs
  in a separate Chromium isolated world: page scripts cannot see it, its channel
  or its globals, and the page's Content-Security-Policy does not apply to it.
  The same holds for replay: generated scripts set scroll positions through a
  DevTools isolated world and never call `evaluate` in the page. Waiting for
  navigations and for the network to settle before closing is tracked from
  Node through Patchright events, so it adds no page code and never enables the
  `Runtime` or `Console` domains. Its warning counts requests and never prints
  their URLs, which may carry tokens.
- **Human-like input sends input events and reads boxes only.** Pointer paths,
  wheel ticks and typed keys are real input events sent through Patchright.
  Positions come from element bounding boxes and the visible area from
  `Page.getLayoutMetrics`, over a short-lived protocol session. Wheel progress
  is read in a DevTools isolated world, never in the page's own world, and no
  `Runtime` or `Console` domain is enabled. The read-back after a wheel uses the
  same technique with a short lookup bound, and the scroll listener it keeps
  (a capture listener on the window, or on the shadow root that holds the
  element, removed when the wheel ends) also lives in the isolated world and
  stores only a position. The input runtime never prints, logs or
  puts a typed value in an error: a failure names the step and the action
  only, and the `::error` marker carries the first line of the engine's message,
  never its call log, which quotes the values an action was given. Patchright's
  own `DEBUG` log would print each typed key, so every replay runs with `DEBUG`
  and `DEBUG_FILE` cleared, in any letter case. The promise covers what the input
  runtime writes: the address in a `::nav`, `::request` or `::block` marker is the
  page's own and may hold a value that the page put in its path. (The run log is separate: its free text may quote short values, as
  described below.)
- **Run logs hold page evidence in plaintext.** A failed replay saves a
  screenshot and the HTML of each open tab under
  `recordings/<slug>/runs/<time>/`, as the page showed them. That can include
  anything visible on the page, such as account data or values the page echoed
  back. `run.json` never records what a step types (a step shows what it acts
  on), and it reduces each address to origin and path. Every free-text field
  (an error message, a warning, the output tail) has every typed value of 4 or
  more characters blanked: each line of a multi-line value on its own, as typed
  and trimmed, also in the forms a browser encodes it in, compared after NFKC
  normalization and full case folding. Every address, in free text or in an
  address field (a step's address, a navigation, a request, the block), is
  rebuilt from what a URL parser makes of it, piece by piece (scheme, host
  labels, port, path segments): a piece that shares a run of 4 characters with
  a typed value, as written or as a browser shows it, is `[redacted]`, and an
  address whose scheme shares one, that does not parse, that is longer than
  4,096 characters or that is nested in another is `[url]`. This blanks more
  than the values themselves (a typed e-mail blanks its domain's labels in
  every address), so that the usual rewrites a browser makes cannot keep part of a value. A
  marker can stand next to text that, with it, spells a typed value (`]abcd`
  after `[redacted]`); that text was never where the value was. Past a work
  budget of 4 million units, counted before any redaction is done, the
  free-text and address fields are withheld (a step's page tag stays); the structured fields
  stay (outcome, step indexes, kinds and statuses, timings, counts, HTTP
  statuses and methods, request failure codes, the block's vendor and support
  ID, evidence file names). A
  shorter typed value (a PIN, say) is not blanked: blanking values that short would
  also erase ordinary words and digits from the message, so such a value may
  appear if the engine or the script quotes it. **Known limitations:** the
  redaction is best effort and has open gaps (unusual Unicode in a host, a
  combining mark next to a value, `+` read as a space and double
  percent-encoding, free-text URLs written without `//`, percent-encoded or
  slashless nested URLs, and the time a very long combining run costs). They are
  tracked as follow-ups of the `review4-redaction` change, so treat `run.json` as
  sensitive too. The evidence files are not
  scrubbed at all. They live under the git-ignored `recordings/` folder: do not
  commit, share or paste them, and note the newest 10 runs are kept. Evidence is
  captured over the DevTools protocol (`Page.captureScreenshot`, `DOM`), never
  with `Runtime` or `Console`: evidence capture runs no code in the page. The script checks once, at
  start, that the run folder is a real directory and not a link; it does not
  check again at capture time, a small local window since the folder sits in
  your own library.
- **Pick-first and repeat are bounded and run no recorded code.** A `pick-first`
  reads at most 500 candidates (100 by default) and a `repeat` runs at most 100
  iterations (12 by default) within 10 minutes of looking, a body of at most 50
  steps, one level deep. Candidate checks are data like every condition: the
  script only builds Patchright locators and in-page reads from literals. A
  value a `pick-first` types is stored in plaintext in `recording.json`, like
  any other, and is redacted in the run log by the same rules.
- **Copied browser profiles contain your sessions.** A copy of a real profile
  holds that profile's session cookies and other logins, so anyone who can read
  the copy can act as you on those sites. Copies are made only under the tool's
  own app-data folder (`~/Library/Application Support/browser-recorder` on
  macOS, `%LOCALAPPDATA%\browser-recorder` on Windows, `$XDG_DATA_HOME` or
  `~/.local/share` on Linux) in directories with mode 0700, never anywhere
  else, and are deleted when the recording or replay ends; leftovers of a
  crashed run are swept at the next start. The original profile is only read,
  never modified. Managed profiles (the tool's own, kept between runs) hold the
  logins you made in them: delete the `profiles` folder there to forget them.
- **Full Disk Access is your decision.** When macOS blocks reading a browser
  profile, the recorder only reports it and names Full Disk Access for your
  terminal app. It never changes system settings, never asks for elevated
  rights and never reads around the block. Granting Full Disk Access gives that
  terminal, and everything started from it, read access to protected data of
  other apps, so grant it only to a terminal you trust.
- **No service of its own and no telemetry.** The app hosts no network
  server and sends no usage data anywhere. Its network access is Patchright downloading
  Chromium on first use, the pages you visit and, when a client certificate is
  in use, the connections described under "Client certificates and the vault"
  below (including a local proxy port).
- **No privilege escalation.** The app never runs `sudo` or an installer with
  elevated rights. On Linux it prints the command for missing system libraries
  and leaves running it to you.

## The MCP server

`browser-recorder mcp` is a stdio MCP server that an AI client starts as a
child process. What it does and does not protect:

- **stdio only.** It opens no port and accepts no remote connection. stdout
  carries protocol messages only; nothing else in the process writes to it.
- **The client name is a consent record, not authentication.** A client is
  known by the name it announces in `initialize`. Any program running as your
  user can announce any name, just as it can run `browser-recorder replay`
  itself, so the permissions stop an AI client from doing more than you
  allowed it, not a hostile local program. A new client starts pending and
  every call is denied until you turn a permission on in the TUI (**MCP**).
  Revoking turns every permission off; forgetting deletes the record.
- **Grants are read at every call** from `mcp/clients.json` in the app data
  folder. A file that cannot be read denies every call; an unknown status in
  it counts as pending. A file a newer version wrote is never rewritten, and
  a damaged one is kept as `clients.json.damaged-<time>` before a new one is
  written. The server and the TUI take turns through `clients.json.lock`, so
  neither can write back a grant the other just revoked. At most 50 clients are stored, so a client that keeps
  changing its name cannot grow the file. The file is plain JSON with no
  secret in it; anyone who can write it can grant access, which is the same
  user who can already run the tool.
- **No typed value reaches a client.** Descriptions and run results are built
  with the run log's redaction: steps show what they act on, never what they
  type, passwords included; addresses keep only origin and path, never the
  query or fragment. A file the server fails to parse is reported without
  its content. Requests, navigations, script stderr and evidence paths are
  never returned. The run folder path is returned; its `run.json` holds the
  same redacted record.
- **A dialog never waits for an answer over MCP.** The script asks for a
  missing dialog answer on its stdout and reads the reply on its stdin; the
  server never sets the ask flag, and stdout is protocol, so a replay started
  by a client dismisses the dialog and fails naming it. Dialog text is shown to
  the client in step descriptions, the same text the page showed; the text a
  prompt was answered with is never returned.
- **The activity log holds no arguments.** `mcp/activity.jsonl` records the
  time, the client, the tool, the outcome and a fixed summary (a slug, a
  count, a run outcome).
- **The Edit permission reads more, and asks first.** `get_recording` returns
  the whole step tree, so what you typed into ordinary fields is visible to the
  client. Passwords, sensitive inputs and URL queries or fragments are replaced
  by `{ "masked": ... }` placeholders, and so is any echo of a sensitive typed
  value elsewhere in the tree. Turning Edit on in the TUI asks for a y/n
  confirmation first; turning it off does not.
- **Edit tools change files, within limits.** `update_recording` and
  `undo_last_change` write only `recording.json` and `script.mjs` of an
  existing recording, after the loader's own check, and never create, rename or
  delete a recording. A payload is limited to 900 KiB and 2000 steps. A
  placeholder keeps its stored value only when sent back whole and in a field of
  the same kind; a password placeholder is accepted only in a sensitive fill on
  the origin it was recorded on (origin pinning), so a client cannot move the
  value to a site it controls and replay it there. Anything else that mentions a
  placeholder is refused, and no stored value appears in a problem, a warning or
  a diff. A client can still type a value of its own, or add a step that sends
  what an earlier step typed: grant Edit with Replay only to a client you would
  let run `browser-recorder replay`.
- **Writes take turns.** Every write of a recording (TUI, MCP server, another
  process) holds `recording.json.lock` in its folder; a lock older than 5 seconds
  is taken over atomically. A revision that no longer matches is refused, so a
  stale client cannot overwrite a newer save.
- **History files hold plaintext.** Before a change, the previous steps are
  written to `recordings/<slug>/history/*.json`, typed values and passwords
  included, exactly as `recording.json` holds them; the newest 20 per recording
  are kept, and they are gitignored with the rest of `recordings/`. Treat them
  like the recording itself: never commit, paste or log them. Only their diff
  text is shown in the TUI and by the tools, with sensitive values masked.
- **Inspection runs the steps before it.** `inspect_page` needs Edit and Replay
  because it replays everything before the chosen step on the real site, which
  sends what you typed in those steps. It reads the page without acting: the
  snapshot drops the contents of text fields and the query of every link, a
  candidate's text and data attributes are cut to 80 characters and omitted for
  fields, and every text then passes the run log's redaction (the recording's
  typed values and the string inputs of the call) and loses control characters.
  The page address is returned as origin and path. The reading is bounded
  (16 KiB of snapshot, 50 candidates, 20 groups, one 64 KiB line), runs headless
  with no run folder, and the scope is a locator sent as data and rendered by
  the script generator, never executed as code. The temporary script sits next
  to the recording's own `script.mjs` (it must resolve `patchright`) and is
  deleted when the run ends; a stale one is swept on the next inspection.
  What a page prints about you, such as a name it echoes without a field,
  can still reach the client: inspect only sites and steps you would let the
  client see.
- **There is no confirmation prompt for a replay**, and a granted Replay
  permission lets the client replay any recording, which sends what you typed
  during that recording to its site again. Grant Replay only to a client you
  would let run `browser-recorder replay`.

## Results and the local server

- **Results are page data.** An extracted value is redacted against the typed
  values of the run and loses its URL query before it is printed, logged or
  returned, but other page content, such as account data, is returned as read.
  A password field cannot be extracted.
- **A preview repeats real actions.** Previewing a result replays the steps
  before it on the real site, with their side effects.
- **`serve` runs recordings for whoever holds the token.** The token comes from
  the environment or a file, never an argument, and is compared in constant
  time. Host, Origin and token are checked before a body is read. Only the
  `--publish` slugs run, headless, and never with a copy of a real profile. It
  listens on loopback unless told otherwise and speaks plain HTTP: put TLS in
  front of anything else.
- **Redirects are not restricted.** A caller input cannot change the origin of
  a URL, but recordings follow the redirects of the site, such as to sign in.

## Client certificates and the vault

A client certificate (`.p12` / `.pfx`) is a private key plus its password. It
is the most sensitive thing browser-recorder handles, so it is stored and passed
on differently from recordings.

### Threat matrix

| Threat                                                         | Response                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone reads the files in your app-data folder                | `certificates/vault.json` is one AES-256-GCM ciphertext (metadata, pfx and password, so even an FNMT subject with the national identity number is encrypted), written with mode 0600 in a 0700 folder. The key is never stored there in the clear.                                                                                                                                                                                                                                                                                                                                                                                                       |
| The vault key is stolen from disk                              | The key lives in the OS keystore: macOS login keychain, Secret Service on Linux, and on Windows a DPAPI blob bound to your user. A stolen copy of the folder alone is useless.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| The vault is tampered with or the keystore is reset            | A failed authentication tag or a key id mismatch gives `vault-unreadable`, and a key gone from the keystore gives `key-missing`. Nothing is used and the file is left untouched.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| The certificate or password leaks through a process            | Secrets travel only on standard input: to the keystore tool, to the inspector child and to the replay script. They are never in argv, in the environment, in `recording.json`, in `script.mjs`, in logs or in messages.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| An AIA URL in a server certificate points somewhere unexpected | Only `http:` and `https:` URLs with no credentials are fetched, at most 5 URLs per certificate and 3 hops per origin, 64 KiB per body, 2 redirects, 5 s per fetch and 10 s overall, with no cookies and no auth header. The answer is kept only if it is a CA certificate, currently valid, issues the previous certificate by signature and the walk ends at an already trusted issuer; anything else is dropped silently.                                                                                                                                                                                                                              |
| Debug logs print the launch options                            | Patchright's `DEBUG` log would print the pfx and password. The TUI clears `DEBUG` and `DEBUG_FILE`, in any letter case (so `debug` on Windows too), when it restarts itself, so debug output is off for the whole session; the inspector and an assigned replay run with both cleared too. Recording with a certificate is refused while `DEBUG` is set only when that restart did not happen (the legacy provider flag was already present, the restart failed, or Node.js uses an OpenSSL older than 3, where the flag is never passed and the TUI never restarts). On such a Node.js the inspector and certificate replays also run without the flag. |
| Shell interpretation of paths and keys                         | Every child runs without a shell. The macOS `security -i` line carries fixed tokens and a key that must match a strict base64 pattern. Commands are absolute (`/usr/bin/security`, `powershell.exe` from `SystemRoot`, `process.execPath`); `secret-tool` is found on `PATH` and that is documented.                                                                                                                                                                                                                                                                                                                                                     |
| A malicious or garbled helper output                           | Inspector and keystore output is validated; anything unexpected gives a typed failure and the helper's stderr is never shown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

### Limits you should know

- **`NODE_OPTIONS` reaches the replay child.** It is kept on purpose, so a
  flag you rely on still works. Anyone who can set it for your user can already
  read your keychain, so this is accepted as a same-user risk. The inspector
  child drops `NODE_OPTIONS`, `DEBUG` and `DEBUG_FILE`.
- **While a certificate is set, the browser ignores TLS errors on origins that
  are not in the list.** Patchright's client-certificate mode routes the
  browser through its own proxy, and the browser stops reporting certificate
  problems for origins the certificate is not offered to. A recording or replay
  with a certificate is therefore not a place to judge whether another site's TLS
  is healthy.
- **A certificate launch opens a local proxy port.** While a certificate is in
  use, the Patchright engine runs a SOCKS5 proxy on `127.0.0.1` on a random
  port for as long as that browser is open. The proxy accepts connections with
  no authentication and, for the listed origins, performs the TLS handshake with
  your certificate. Any local process or account on the same machine can
  connect to it for that time and reach the listed sites as you. The proxy
  belongs to the engine, so this repository cannot close it. Do not use client
  certificates on shared or multi-user machines.
- **A certificate launch connects to the listed sites.** Before the browser
  starts, browser-recorder connects to every origin in the list to read its
  certificate chain, and may fetch AIA issuer URLs named by a server
  certificate (see the threat matrix for the limits).
- **Proxy variables are ignored by the chain probe and the issuer fetcher.**
  They connect directly and do not read `HTTPS_PROXY` or `NO_PROXY`, although
  the browser's own certificate tunnel does. Behind a proxy that blocks direct
  connections, each probe waits for its timeout, chain completion cannot
  succeed and a server that omits its intermediate certificate shows the 503
  page. Proxy support is not implemented.
- **The certificate is offered to every origin in the list.** List only the
  sites that should see it. Only exact origins match: a wildcard such as
  `https://*.example.test` is refused as an invalid origin. Saving a
  recording made with a certificate adds every https origin the recording
  visited to the list, login hops through an identity provider included, so
  review the list afterwards and trim it with `c` in the library.
- **Which authorities are trusted.** While a client certificate is in use,
  Node trusts its default store, the operating system's store and the
  intermediates browser-recorder fetched through AIA and verified: a CA
  certificate, currently valid, that issues the previous certificate by
  signature, in a chain that ends at an issuer that was already trusted. That is
  what lets a server that omits its intermediate certificate work, as it does in
  a normal browser. The lists are applied before the browser starts and only
  for a launch with a certificate; a recording gets Node's previous list back
  when it ends. Server verification is never disabled: only the probe that reads
  the chain skips it, it sends no client certificate and no data, and nothing it
  reads is trusted merely because it was seen. An authority that is in neither
  Node's list nor the operating system's store still needs
  `NODE_EXTRA_CA_CERTS=/path/to/authority.pem`. The operating system store is
  read through Node and holds public trust anchors only; the vault's keystore
  entry is never touched.
  When the chain cannot be completed, nothing is added and Patchright shows a
  503 page for that site while the replay still reports success.
- **Plain-text recordings still apply.** A recording stores only the
  certificate's id and origins, but everything you type on the site is still
  plaintext in `recording.json` (see above).
- **Resetting.** Deleting the `certificates` folder in the app-data folder and
  the keystore entry removes every certificate. The app tells you which folder
  when the vault or its key is gone.
