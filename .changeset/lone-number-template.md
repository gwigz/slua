---
"@gwigz/slua-tstl-plugin": patch
---

Keep `tostring` when a template literal is a single number interpolation (`` `${n}` ``) with `numericConcat` on, so the result is a string
