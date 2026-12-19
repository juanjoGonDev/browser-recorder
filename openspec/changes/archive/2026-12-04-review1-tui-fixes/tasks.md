# Tasks

- [x] D1 Tab skips the hidden origins field in the library `c` picker.
- [x] D2 Esc clears the last error (certificates mode and library mode).
- [x] D3 Recording names stay readable between 40 and 56 columns.
- [x] D4 Duplicate certificate labels keep their ` (2)` suffix at 80x24.
- [x] D5 Import form error lines are never cut off at the minimum size.
- [x] D6 A late certificate-list load keeps the user's choice.
- [x] D14 A long label in the certificate picker keeps status and position.
- [x] D12 Replace width assertions that cannot fail.
- [x] D7 Document the real DEBUG behaviour.
- [x] D8 Correct the `b` picker fallback wording.
- [x] D9 Complete the keys table.
- [x] D10 Correct the password and suggested-label claims.
- [x] D11 Correct the input-timing constant wording.
- [x] D13 Record the version decision (no `package.json` change); recorded, owner decision pending.

## Notes

- D5: the import forms are fixed and pinned at 80x10. The new recording form
  with a certificate, a profile note and an expired warning still overflows on
  very short terminals; that overflow predates the vault and is left as is.
- D10: docs corrected, code unchanged (see proposal).
- D13: no `package.json` change; owner decision pending.
