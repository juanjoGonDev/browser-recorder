# Design

`jsString` remains the single boundary for recorded strings. After
`JSON.stringify` and the existing line-separator and angle-bracket handling,
it also replaces every slash with `\u002F`. This prevents a raw `</script>`
delimiter in generated source while JavaScript parsing preserves the input
string.

`jsNumber` first rejects non-finite values, then uses the number's native
string representation as a JavaScript numeric literal. Finite number-to-string
conversion cannot include arbitrary code, and preserves the generated numeric
value without treating numeric data as JSON-serialized code. Unit cases cover
smallest/largest finite values and exponent notation.
