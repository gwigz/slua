---
"@gwigz/slua-tstl-plugin": patch
---

define folding keeps a folded branch's locals in their own scope, leaves parameters and locals that share a define's name alone, replaces shorthand `{ DEBUG }`, and folds `&&`, `||` and `?:` with JS truthiness
