# Proposal: MCP clients understand workflow recordings

## Intent

The owner wants to tell an AI client "adapt the script so it looks for
bookings from this date" and have it do it well. Before an AI can change a
recording it must see what the recording does now (conditions, loops, inputs,
locators), run it with inputs, and see how the page it acts on is built, for
example how a date picker marks its days. The MCP server (PR #28) predates
every workflow feature: it describes steps as a flat list, cannot pass inputs,
and knows nothing of skipped steps or not-found outcomes.

This change brings the MCP server up to date with the stack below it and adds
the read side of editing. The write side (validate, update, undo, history,
restore) is `mcp-recording-editing`, stacked on this one.

## Delivery and slicing

The owner's plan named one pull request for MCP editing, after the stack was
reordered so the MCP server comes last. Adapting the existing tools plus every
editing tool forecasts about 128 changed paths, so it is split in two, each
under 95:

| Order | Change | Branch | Scope |
| --- | --- | --- | --- |
| 0 | reconciliation (task R) | `feat/mcp-server` (PR #28) | merge the inputs stack; compile and minimal behavior fixes |
| 1 | `mcp-recording-insight` (this) | `feat/mcp-recording-insight` | existing tools adapted; `edit` grant; get_recording, inspect_page, guide |
| 2 | `mcp-recording-editing` | `feat/mcp-recording-editing` | validate, update, undo, masked values, history, restore in the TUI |

## Scope

In:

- Task R on `feat/mcp-server`: merge `feat/editor-inputs-and-loops`, make the
  MCP code compile against the new step model, refuse to replay a recording
  with a required input (no way to pass one yet), and report not-found runs
  as `replay-failed`. Nothing else.
- `describe_recording` (read): steps with depth, parent and branch, each
  described with its condition, loop or bound value; the recording's input
  declarations and a JSON Schema for its inputs; no typed value, no secret.
- `replay_recording` (replay): typed `inputs`; invalid inputs are a tool error
  naming each input; results gain the inputs used (masked like the run log),
  step counts with skipped steps, and the `none-found` and `exhausted` codes.
- `get_last_run` (read): the same result fields from the run log.
- A new permission group `edit`, off for every client until the owner turns
  it on in the TUI MCP screen after a warning.
- `get_recording` (edit): the full step tree with every step's number,
  locators, conditions, loops, pick-first steps and inputs, and the revision
  to edit against. Passwords, sensitive values and URL queries are replaced by
  masked placeholders that the next change knows how to keep.
- `inspect_page` (edit and replay): replay headless up to a step, stop before
  it, and return a bounded, redacted accessibility snapshot of the page and
  candidate locators with their match counts, so the AI can see how a date
  picker is built.
- `get_editing_guide` (read): a built-in guide to the step model, predicates,
  date formats, inputs, templates, pick-first, repeat, masked values and good
  locator practice; the server instructions point to it, and the new tools
  carry full JSON Schemas.

Out (next change or follow-ups): any write, MCP prompts and resources,
dynamic per-recording tools, remote transport (stays off), arbitrary code.

## Risks

- `get_recording` shows typed text that `describe_recording` never showed:
  that is why it needs a separate grant, off by default, with a warning.
- `inspect_page` runs real steps with real side effects up to the chosen step,
  and returns page content: it needs both `edit` and `replay`, runs headless,
  is bounded and redacted, and its description says so.
- Patchright's `ariaSnapshot` must be available in the pinned version; the
  design has an in-page fallback.

## Success criteria

- An AI client can list, describe, inspect and replay the cookbook recording
  with `from` as an input, and tell "no slot" from "broken" by error code.
- A client without `edit` sees exactly what it saw before, plus the new
  description fields that hold no typed value.
