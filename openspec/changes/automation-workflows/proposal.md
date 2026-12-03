# Proposal: Programmable browser automation workflows

## Intent

Evolve browser-recorder from a faithful session recorder into a reusable, deterministic browser automation tool. Record once, customize a workflow, automate anywhere. Preserve standalone Patchright ESM generation and the existing recording experience.

## Scope

- Guided TUI workflow editor, advanced JSON editing and standalone JavaScript export.
- Versioned automation steps, typed inputs, variables, extraction, predicates, assertions and explicit output.
- Nested conditional paths and branch recording, with truthful progress and explicit timing.
- Machine-readable CLI results and a dedicated HTTP server for remote execution, including n8n integration and Docker distribution.
- MCP server exposing existing workflows to AI clients, backed by the same application services.
- Follow-up capabilities: partial recording, breakpoints, reusable subflows, loops, bounded retries, secrets, list and HTTP response extraction, execution history, change detection, alternative locators, assisted selector repair and a community n8n node.

## Decisions

The primary remote execution integration is a standalone REST server, not n8n Execute Command. The CLI remains useful locally. n8n owns schedules and notifications. No separate browser engine, arbitrary remote code execution, or visual graph editor in the initial scope. No AI is required to evaluate deterministic conditions.

## Capabilities

New: automation-workflows, structured-results, automation-server, mcp-server.
Modified: script-library, script-generation, replay, tui, cli.
Existing capture, browser selection and profile isolation remain supported.

## Delivery

Land the design first for review, then implement the ordered work packages in tasks.md under SDD and strict TDD. Optional follow-ups remain explicitly scoped and require their own detailed acceptance criteria before implementation. This proposal changes no runtime behavior or release version.

## Success criteria

- Existing recordings replay unchanged, including standalone scripts and timing modes.
- A user can edit a recorded product-check workflow, add predicates and return typed data without writing JavaScript.
- n8n can invoke a published workflow through HTTP and distinguish unavailable stock from an execution error.
- MCP clients can discover and execute approved workflows with typed inputs and structured outputs.
- Branch progress and profile cleanup are accurate on success, failure and cancellation.
