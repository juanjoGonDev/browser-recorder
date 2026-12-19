# Tasks: library loading state

1. [x] RED: opening the Library with a pending listing draws `Loading recordings…`, not the empty state, and the rows once it returns. Evidence: `tui-session.test.ts` failed with `No recordings yet.` in the frame.
2. [x] RED: a freshly opened Library is loading; `library-loaded` and `library-listing-failed` clear it; reopening loads again. Evidence: `app-reducer.test.ts` "loading" failed with `undefined`.
3. [x] GREEN: `isLoading` on `LibraryScreen`, set in `screenFor('library')`, cleared in `libraryLoaded` and `libraryListingFailed`. Evidence: `1e3a663`.
4. [x] RED/GREEN: the empty body renders the loading line without the hint; a finished empty listing keeps the hint and a finished listing shows the rows. Evidence: `library-screen.test.ts` "while the recordings load"; `1e3a663`.
5. [x] Docs: "Library loading state" requirement in the TUI spec and one README sentence.
6. [x] Run typecheck, strict lint, format check, deadcode, dependency check and the TUI and composition unit suites. Evidence: all green; the PR stays at or below 98 changed paths.
