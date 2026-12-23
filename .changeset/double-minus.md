---
"@gwigz/slua-tstl-plugin": patch
---

A minus in front of a negative value, such as `-Row.Start` with `Start = -380` or `-(-x)`, compiles to `-(-380)` instead of `--380`, which Luau read as a comment
