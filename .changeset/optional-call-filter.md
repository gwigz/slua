---
"@gwigz/slua-tstl-plugin": patch
---

The filter optimization no longer crashes on optional calls (`fn?.(x)`), and its temps no longer shadow an optional chain's
