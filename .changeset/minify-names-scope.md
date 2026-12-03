---
"@gwigz/slua-tstl-plugin": patch
---

minifyNames no longer gives an inner local a name an enclosing block still uses, and names a local function before renaming its body so recursion keeps working
