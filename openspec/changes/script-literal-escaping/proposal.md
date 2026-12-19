# Script literal delimiter escaping

## Problem

The shared string serializer now escapes the full script-tag delimiter set,
but CodeQL alerts #12-16 still point to the finite-number serializer's
`JSON.stringify` output where generated expressions embed numbers. Those
values are numeric data, but the analyzer still treats that serialization as
potentially unsafe code construction.

## Change

Keep the string delimiter escapes and serialize finite numbers using native
number-to-string conversion after the existing finiteness check. The result is
a JavaScript numeric literal without passing through `JSON.stringify`; no
recording format or public API changes.
