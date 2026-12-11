# Book the first free appointment

Goal: open a booking calendar, page forward until a day on or after a given
date has a free slot, click the first such slot and fail with a clear exit code
when there is none.

This needs two steps that `recording.json` can hold and the recorder can show
and replay (the editor shows them but does not edit them yet): a `repeat` that
pages forward, and a `pick-first` that books the slot.

## The recording

The input `from` is the earliest day you accept; it defaults to today.

```json
{
  "schemaVersion": 3,
  "inputs": [
    {
      "name": "from",
      "type": "date",
      "isRequired": false,
      "default": { "kind": "relative", "days": 0 }
    }
  ],
  "events": [
    {
      "kind": "page-opened",
      "offsetMs": 0,
      "pageId": "page1",
      "openerPageId": null,
      "cause": "user",
      "url": "about:blank"
    },
    {
      "kind": "goto",
      "offsetMs": 0,
      "pageId": "page1",
      "url": "https://booking.example/calendar"
    },
    {
      "kind": "repeat",
      "offsetMs": 200,
      "pageId": "page1",
      "until": {
        "windowMs": 3000,
        "predicate": {
          "kind": "some",
          "target": {
            "locator": { "kind": "css", "selector": "button.slot" },
            "nth": null,
            "framePath": [],
            "description": "slot buttons"
          },
          "where": {
            "kind": "all",
            "predicates": [
              { "kind": "element", "state": "enabled" },
              {
                "kind": "date",
                "source": { "kind": "attribute", "name": "data-date" },
                "formats": ["iso"],
                "range": {
                  "kind": "on-or-after",
                  "date": { "kind": "input", "name": "from" }
                }
              }
            ]
          },
          "maxCandidates": 100
        }
      },
      "maxIterations": 12,
      "ifExhausted": "fail",
      "body": [
        {
          "kind": "click",
          "offsetMs": 400,
          "pageId": "page1",
          "target": {
            "locator": {
              "kind": "role",
              "role": "button",
              "name": "Next month"
            },
            "nth": null,
            "framePath": [],
            "description": "Next month"
          },
          "button": "left",
          "modifiers": []
        }
      ]
    },
    {
      "kind": "pick-first",
      "offsetMs": 800,
      "pageId": "page1",
      "target": {
        "locator": { "kind": "css", "selector": "button.slot" },
        "nth": null,
        "framePath": [],
        "description": "slot buttons"
      },
      "where": {
        "kind": "all",
        "predicates": [
          { "kind": "element", "state": "enabled" },
          {
            "kind": "date",
            "source": { "kind": "attribute", "name": "data-date" },
            "formats": ["iso"],
            "range": {
              "kind": "on-or-after",
              "date": { "kind": "input", "name": "from" }
            }
          }
        ]
      },
      "action": { "kind": "click" },
      "windowMs": 5000,
      "maxCandidates": 100,
      "ifNone": "fail"
    }
  ]
}
```

## Why it is written this way

- **A group locator.** `target` matches many elements on purpose: a
  `pick-first` and a `some` look at every match, in page order, and `where`
  decides for each one (`element`, `text`, `number` and `date` checks, with
  `not`, `all` and `any`). A normal step still refuses a target that matches
  more than one element.
- **`data-date`.** Read the day from an attribute the page keeps in a fixed
  format (`iso`) rather than from visible text that changes with the language.
  A candidate whose date cannot be read is skipped; if no candidate had a
  readable date at all, the replay stops with a technical error (exit 1), not
  a not-found, because the page is not what the recording expects.
- **`maxCandidates`.** At most this many candidates are read (default 100,
  most 500). A longer list is cut and the replay prints one warning.
- **`ifNone`.** `fail` (default) stops with exit 3 when nothing matched
  inside `windowMs`; `skip` marks the pick `skipped` and goes on.
- **`ifExhausted`.** The repeat runs its body, checks `until` again, and stops
  after `maxIterations` (default 12, most 100). `fail` stops with exit 3;
  `continue` prints a warning and goes on to the next step. The loop checks
  `until` first, so when the slot is already there the body never runs.
- **Pauses.** The body keeps its recorded pauses in every iteration. The time
  spent looking is not charged against the recorded schedule.

## Running it

```sh
browser-recorder replay book-first-appointment --input from=2027-01-15
```

The output shows `repeat 3/12` while it pages and `picked 2 of 31` for the
chosen slot. Exit codes: 0 booked, 1 technical error, 3 nothing to act on (no
candidate matched, or the repeat ran out of iterations).

A hand run of the generated `script.mjs` prints the same progress lines
(`::iter`, `::pick`, `::none`) and exits the same way.

## Testing it without waiting for the calendar

Pin the day the replay treats as today:

```sh
BROWSER_RECORDER_TODAY=2026-12-10 node script.mjs
```

Pointing the recording at a saved copy of the calendar page gives a run that
does not depend on real availability.
