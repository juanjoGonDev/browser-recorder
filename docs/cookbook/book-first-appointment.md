# Book the first free appointment

Goal: open a booking calendar, page forward until a day on or after a given
date has a free slot, click the first such slot and fail with a clear exit code
when there is none.

This needs two steps that the recorder can show, edit and replay: a `repeat`
that pages forward, and a `pick-first` that books the slot. You can write them
in `recording.json` (below) or build them in the terminal editor (see
[In the TUI](#in-the-tui)).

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

## In the TUI

Record the booking once the plain way: open the calendar, click "Next month",
click a free slot. Then open it in the editor (`e` in the library) and:

1. Press `n`, then `a`: name the input `from`, set its type to `date`, make it
   not required and type `today` as its default. `Enter` applies, `Esc` goes back.
2. Select the slot click and press `f`: it becomes a `pick-first` on every
   match of the slot locator, checking for a date on or after `{from}`. Press
   `e` to read the date from an attribute (`Read: attribute`, `data-date`).
3. Select the "Next month" click and press `l`: it is wrapped in a `repeat`
   that waits until the slot target shows. Press `e` and set the check to
   `some` of the slot buttons whose date is on or after `{from}`, and the
   window to something short such as 0.5 s.
4. Press `s` to save. Replaying from the library asks for `from` first.

The same keys bind a fill to an input (`b`), unwrap a repeat (`x`) and move a
step into or out of its body (`m`).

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
