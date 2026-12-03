---
"@gwigz/slua-tstl-plugin": patch
---

the filter optimization only inlines callbacks that take the value alone, so a callback reading the index or the array keeps TSTL's filter
