# Design

`jsString` remains the single serialization boundary. After JSON.stringify
and the existing line-separator and angle-bracket handling, it also replaces
every slash with \u002F. This prevents a raw </script> delimiter in generated
source while JavaScript parsing preserves the input string.

Number serialization and all generated runtime values remain unchanged.
