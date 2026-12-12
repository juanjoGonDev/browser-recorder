# Script literal delimiter escaping

## Problem

The shared string serializer escapes angle brackets but leaves the slash in a
script terminator such as </script> raw. CodeQL flags generated condition
expressions that use values passed through this serializer. The values are
data, but encoding the full script-tag delimiter set makes that boundary
explicit and analyzable.

## Change

Escape slash as the JavaScript Unicode escape \u002F alongside the existing
angle-bracket escapes. JavaScript still evaluates the literal to the original
string; no recording format or public API changes.
