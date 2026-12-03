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
- **No network service and no telemetry.** The app listens on no port and sends
  nothing anywhere. The only network access is Patchright downloading Chromium
  on first use.
- **No privilege escalation.** The app never runs `sudo` or an installer with
  elevated rights. On Linux it prints the command for missing system libraries
  and leaves running it to you.

## Client certificates and the vault

A client certificate (`.p12` / `.pfx`) is a private key plus its password. It
is the most sensitive thing browser-recorder handles, so it is stored and passed
on differently from recordings.

### Threat matrix

| Threat                                              | Response                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone reads the files in your app-data folder     | `certificates/vault.json` is one AES-256-GCM ciphertext (metadata, pfx and password, so even an FNMT subject with the national identity number is encrypted), written with mode 0600 in a 0700 folder. The key is never stored there in the clear.                                                   |
| The vault key is stolen from disk                   | The key lives in the OS keystore: macOS login keychain, Secret Service on Linux, and on Windows a DPAPI blob bound to your user. A stolen copy of the folder alone is useless.                                                                                                                       |
| The vault is tampered with or the keystore is reset | A failed authentication tag or a key id mismatch gives `vault-unreadable`, and a key gone from the keystore gives `key-missing`. Nothing is used and the file is left untouched.                                                                                                                     |
| The certificate or password leaks through a process | Secrets travel only on standard input: to the keystore tool, to the inspector child and to the replay script. They are never in argv, in the environment, in `recording.json`, in `script.mjs`, in logs or in messages.                                                                              |
| Debug logs print the launch options                 | Patchright's `DEBUG` log would print the pfx and password. Recording with a certificate is refused while `DEBUG` is set; the relaunched TUI, the inspector and an assigned replay run with `DEBUG` and `DEBUG_FILE` cleared.                                                                         |
| Shell interpretation of paths and keys              | Every child runs without a shell. The macOS `security -i` line carries fixed tokens and a key that must match a strict base64 pattern. Commands are absolute (`/usr/bin/security`, `powershell.exe` from `SystemRoot`, `process.execPath`); `secret-tool` is found on `PATH` and that is documented. |
| A malicious or garbled helper output                | Inspector and keystore output is validated; anything unexpected gives a typed failure and the helper's stderr is never shown.                                                                                                                                                                        |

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
- **The certificate is offered to every origin in the list.** List only the
  sites that should see it, and prefer exact origins to broad ones.
- **Which authorities are trusted.** Patchright checks the server's certificate
  with Node's built-in CA list, not the operating system's store. A server whose
  authority is only in the OS store (common for government sites) fails until you
  give Node the authority with `NODE_EXTRA_CA_CERTS=/path/to/authority.pem`.
  Reading certificates out of the OS stores (macOS keychain, Windows store, NSS)
  is out of scope: `security export` cannot export a single identity and would
  export all of them.
- **Plain-text recordings still apply.** A recording stores only the
  certificate's id and origins, but everything you type on the site is still
  plaintext in `recording.json` (see above).
- **Resetting.** Deleting the `certificates` folder in the app-data folder and
  the keystore entry removes every certificate. The app tells you which folder
  when the vault or its key is gone.
