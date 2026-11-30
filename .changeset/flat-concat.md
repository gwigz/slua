---
"@gwigz/slua-tstl-plugin": minor
---

emit string concatenation flat: `+` chains and template literals print as `a .. b .. c` instead of `(a .. b) .. c`, which Luau compiles to one `CONCAT` and darklua parses without the nesting slowdown
