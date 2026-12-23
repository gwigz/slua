---
"@gwigz/slua-tstl-plugin": minor
---

A record with the keys 1 to n in order, such as `{ [Field.Score]: 0, [Field.Name]: "" }` with `const enum` members, compiles to a plain list, `{0, ""}`. The table is the same and the script is smaller. A field that starts as `undefined` is written as `nil` in its place. Records with a gap or another key keep their keys, and so do ones made mostly of locals, which a list would have to copy
