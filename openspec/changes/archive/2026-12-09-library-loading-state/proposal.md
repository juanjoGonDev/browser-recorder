# Library loading state

## Why

Opening the Library showed "No recordings yet." and the hint to create a
first recording, and the recordings appeared a few seconds later. The
navigation built a Library screen with an empty `entries` list before the
listing returned (`screenFor('library')` in `app-reducer.ts`), and the
renderer read any empty list as an empty library. "Not read yet" and
"read and empty" could not be told apart.

## What changes

- `LibraryScreen.isLoading`: true on a freshly opened Library, cleared by
  `library-loaded` and `library-listing-failed`. Background refreshes do
  not set it, so an open Library keeps its rows.
- An empty Library that is loading renders a muted `Loading recordings…`
  line (the style of `Detecting browsers…`) and no create hint. A failed
  listing keeps its existing error-only body.
- Spec: new requirement "Library loading state" in `openspec/specs/tui`.
  README: one sentence in the Library step.

## Out of scope

An animated spinner: the frame scheduler only ticks on the setup,
recording and replay screens, and a static spinner glyph would look stuck.
