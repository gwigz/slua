---
"@gwigz/slua-tstl-plugin": patch
---

the indexOf optimization keeps a bare `string.find` only in conditions and compares it with nil where the presence check is used as a value
