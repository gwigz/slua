---
"@gwigz/slua-tstl-plugin": patch
---

shaking keeps the declarations a module's top-level statements use, so `add("boot")` no longer outlives `add`
