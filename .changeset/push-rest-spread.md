---
"@gwigz/slua-tstl-plugin": patch
---

`arr.push(...rest)` and `arr = [...arr, ...rest]` on a function's own rest parameter no longer compile to an undeclared variable
