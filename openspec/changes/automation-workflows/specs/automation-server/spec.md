# Automation server

## ADDED Requirements

### Requirement: Local HTTP server
`browser-recorder serve` MUST run as a plain foreground process on loopback by default, with no Docker or other container needed. It MUST expose `/health`, `/v1/scripts`, `/v1/scripts/:slug` and `POST /v1/scripts/:slug/run`, reuse the shared replay service, run headless and return the result envelope.

#### Scenario: n8n scheduled run
- GIVEN an authenticated request for a published recording with valid inputs
- WHEN its availability assertion is false
- THEN HTTP 200 returns the envelope with status `succeeded` and `output.isAvailable` false

#### Scenario: Technical failure
- GIVEN a required extract whose element is gone
- WHEN the route is called
- THEN HTTP 200 returns status `failed` and a stable error code

#### Scenario: Blocked or nothing found
- GIVEN a run that was blocked, found no candidate or exhausted a repeat
- WHEN the envelope is returned
- THEN `error.code` is `blocked`, `none-found` or `exhausted`, as over MCP

### Requirement: Authenticated and bounded
Protected routes MUST require a bearer token read from the environment or a file, compared in constant time, and the server MUST refuse to start without one. Only published slugs MUST run, a client MUST NOT supply source, paths, a browser or a profile, and body size, result size, rate, concurrency and run duration MUST be bounded.

#### Scenario: No credentials
- GIVEN a missing or wrong token
- WHEN a protected route is called
- THEN HTTP 401 is returned and no browser starts

#### Scenario: Unpublished
- GIVEN a recording not passed to `--publish`
- WHEN its run route is called
- THEN HTTP 404 is returned

#### Scenario: Busy
- GIVEN a run in progress and no free capacity
- WHEN another request waits past the bound
- THEN it gets HTTP 409 or 429 and the first run is unaffected

#### Scenario: Unknown published slug
- GIVEN `--publish` names a recording that cannot be served
- WHEN `serve` starts
- THEN it prints which one and exits with a non-zero code without listening

#### Scenario: Unfinished body
- GIVEN a request whose body never ends
- WHEN its Host or token is wrong, or the server stops
- THEN it is refused without reading the body, or dropped, and shutdown completes

### Requirement: Caller inputs keep the origin
A caller input MUST NOT change the origin of a URL. Redirects made by the visited site are not restricted, because recordings legitimately follow them, for example to sign in.

#### Scenario: Redirect to sign-in
- GIVEN a published recording whose site redirects to another origin
- WHEN it runs
- THEN the redirect is followed

### Requirement: Private output
Responses MUST NOT contain typed values, URL queries, page HTML or raw stderr, and logs MUST NOT contain the token.

#### Scenario: Redaction
- GIVEN a run whose page echoes a typed input
- WHEN the response is returned
- THEN the value is masked

### Requirement: Docker is optional
A container image and Compose example MAY be provided as convenience. No requirement, test or document step MAY depend on Docker, and platform support MUST be claimed only after a smoke test on that platform.

#### Scenario: No Docker
- GIVEN a machine without Docker
- WHEN `serve` is started
- THEN every route works the same
