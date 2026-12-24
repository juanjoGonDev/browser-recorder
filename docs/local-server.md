# Local automation server

Run published recordings over HTTP on your own machine, for example from n8n.
No Docker is needed.

## Start it

Put a random token of at least 16 characters in the environment or in a file.
It is never passed as an argument.

```bash
export BROWSER_RECORDER_SERVER_TOKEN="$(openssl rand -hex 32)"
browser-recorder serve --publish check-product
```

`BROWSER_RECORDER_SERVER_TOKEN_FILE=/path/to/token` works too. Options:
`--publish <slug>` (repeat for more), `--host` (default `127.0.0.1`) and
`--port` (default `3030`). Stop it with Ctrl+C or SIGTERM: running replays are
cancelled and their profile copies removed.

## Routes

| Method | Path                    | Needs the token |
| ------ | ----------------------- | --------------- |
| GET    | `/health`               | no              |
| GET    | `/v1/scripts`           | yes             |
| GET    | `/v1/scripts/:slug`     | yes             |
| POST   | `/v1/scripts/:slug/run` | yes             |

```bash
curl -s http://127.0.0.1:3030/v1/scripts/check-product/run \
  -H "Authorization: Bearer $BROWSER_RECORDER_SERVER_TOKEN" \
  -d '{"input":{}}'
```

A run answers 200 with the result envelope, whether it succeeded or failed:
read `status`, `output` and `error`. Other answers: 400 bad input, 401 token,
403 unknown `Host` or `Origin`, 404 unknown or unpublished, 405 method, 409
busy, 413 body over 64 KiB, 429 too many requests or waiters, 503 could not
start.

## Limits

- One run at a time; two more may wait 10 seconds.
- A run is cancelled after 10 minutes. 60 authorised requests per minute.
- Runs are headless. A recording that copies a real browser profile is never
  served.
- Redirects are not restricted, because recordings follow them (sign-in). Your
  inputs cannot change the origin of a URL, but the site can send the browser
  elsewhere: publish only recordings for sites you trust.
- The `Host` header must be `127.0.0.1`, `localhost`, `[::1]` or the `--host`
  value, with the port (which may be left out on port 80). Behind a reverse
  proxy, forward one of those. The check stays strict with `--host 0.0.0.0`:
  another machine asking by this machine's address gets 403, so put a reverse
  proxy with TLS in front that sends an accepted `Host`.
- The token, `Host` and `Origin` are checked before any body is read.
- `serve` does not start when a `--publish` slug has no recording it can serve.
- A failed run carries `error.code`: the code of the failed result, or
  `blocked`, `none-found`, `exhausted`, `cancelled` or `replay-failed`.

## n8n

1. Schedule Trigger.
2. HTTP Request: `POST http://127.0.0.1:3030/v1/scripts/check-product/run`,
   Header Auth credential `Authorization: Bearer <token>`, JSON body
   `{"input":{}}`.
3. IF on `{{ $json.output.isAvailable }}`, or Switch on `{{ $json.status }}`.
