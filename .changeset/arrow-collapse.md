---
"@gwigz/slua-tstl-plugin": patch
---

`() => fn()` collapses to `fn` only when `fn` is a function declaration, an import or a const declared before the arrow, and `() => { fn() }` only when `fn` returns nothing
