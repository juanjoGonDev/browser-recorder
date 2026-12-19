# Tasks

- [x] 1. Specify insertion of any supported recording event, branch placement, validation, timing, undo and sensitive-value masking.
- [x] 2. Add failing key/reducer and domain tests for opening insertion mode and inserting root, nested and composite events; verify expected failures before production changes.
- [x] 3. Implement event insertion as a pure tree edit and connect the editor key, text input, submit validation and error handling.
- [x] 4. Render paste guidance and a safe JSON field; test malformed input remains editable and sensitive strings never appear in the frame.
- [x] 5. Verify undo, tab ordering, branch depth, duration and empty-recording behavior with focused tests, including triggered follow-up events.
- [x] 6. Run focused TUI tests, then `pnpm quality`, `pnpm test:coverage`, and `pnpm build`; use `pnpm format` if needed.
