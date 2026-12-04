---
"@gwigz/slua-types": minor
"@gwigz/slua-tstl-plugin": minor
---

type pcall, xpcall and string.match as LuaMultiReturn so destructuring them works, and report error 90030 when a multi-return call is used whole as a condition or an equality operand. breaking: `pcall(f) === true` and `if (pcall(f))` no longer compile, use `pcall(f)[0]`
