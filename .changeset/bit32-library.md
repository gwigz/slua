---
"@gwigz/slua-tstl-plugin": patch
---

Scripts can call `bit32` directly: `bit32.countrz(x)` no longer stops with "Invalid ambient identifier name 'bit32'", and a script's own variable named `bit32` is no longer read as the library
