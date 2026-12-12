# Tasks

- [x] Add a failing round-trip regression assertion that no raw slash remains
  in the serialized </script> value.
- [x] Escape slash in jsString and update the active script-generation spec.
- [x] Add round-trip cases for finite numeric boundary and exponent literals.
- [x] Use number-to-string conversion after rejecting non-finite values.
- [ ] Cascade the change through #30-#51; rerun CodeQL and verify alerts
  #12-16 close.
