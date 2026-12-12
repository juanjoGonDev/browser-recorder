## ADDED Requirement: Safe script delimiters

String literals embedded in generated JavaScript MUST encode <, >, and / as
the Unicode escapes \u003C, \u003E, and \u002F.

### Scenario: Script terminator in a value

- GIVEN a recorded string contains </script>
- WHEN it is emitted as a JavaScript literal
- THEN its source contains no raw <, >, or / and evaluates to the original
  string.

## ADDED Requirement: Finite numeric literals

Numbers embedded in generated JavaScript MUST be finite numeric values and
MUST remain valid JavaScript numeric literals with the same value. Non-finite
numbers MUST be refused before source is emitted.

### Scenario: Finite numeric boundaries

- GIVEN the smallest and largest finite numbers and values in exponent form
- WHEN each is emitted as a numeric literal
- THEN evaluating the literal yields the same number.
