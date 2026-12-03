# Automation server

## ADDED Requirements

### Requirement: Dedicated HTTP execution
The system MUST expose an opt-in REST server with /health, versioned script list/describe/run and run status/cancel routes. The server MUST reuse the shared runner and default to loopback and headless execution.

#### Scenario: n8n scheduled run
- GIVEN an authenticated n8n HTTP request for a published workflow and valid inputs
- WHEN the workflow returns available false
- THEN HTTP returns a terminal succeeded result with false in output

#### Scenario: Async polling
- GIVEN an accepted asynchronous run
- WHEN the caller polls its run ID
- THEN the API reports queued/running or the same terminal result
- AND cancellation is idempotent and releases the profile

### Requirement: Secure bounded execution
The server MUST authenticate protected endpoints, restrict published workflows and enforce schema, egress, concurrency, timeout and resource policies. It MUST NOT accept arbitrary source or paths or expose secrets.

#### Scenario: Unauthorized execution
- GIVEN missing or invalid credentials
- WHEN a protected route is called
- THEN HTTP returns 401 without spawning a browser

#### Scenario: Disallowed target
- GIVEN a URL or redirect outside the configured policy
- WHEN a remote run attempts navigation
- THEN the run is rejected or terminated without exposing protected network content

#### Scenario: Contended profile
- GIVEN two concurrent requests sharing a managed profile
- WHEN both are submitted
- THEN only one uses the profile at once and the queue or conflict is bounded

### Requirement: Container delivery
The system MUST document a private-network Compose deployment, healthcheck, non-root execution and secret handling. ARM64 and AMD64 support MUST be claimed only after successful browser smoke tests.

#### Scenario: Separate containers
- GIVEN browser-recorder and n8n on a private Docker network
- WHEN n8n invokes the run endpoint
- THEN n8n does not need browser dependencies or shell execution
