## ADDED Requirement: Safe script delimiters

String literals embedded in generated JavaScript MUST encode <, >, and / as
the Unicode escapes \u003C, \u003E, and \u002F.

### Scenario: Script terminator in a value

- GIVEN a recorded string contains </script>
- WHEN it is emitted as a JavaScript literal
- THEN its source contains no raw <, >, or / and evaluates to the original
  string.
