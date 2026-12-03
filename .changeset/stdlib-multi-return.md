---
"@gwigz/slua-types": minor
---

type variadic stdlib returns (select, unpack, coroutine.yield, string.gmatch, 3-arg string.byte and more) as LuaMultiReturn so destructuring them works, and let void callbacks pass to coroutine.create and wrap. breaking: their value-position results are now tables
