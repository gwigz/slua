---
"@gwigz/slua-types": minor
"@gwigz/slua-tstl-plugin": patch
---

lljson options take no required replacer, Luau `{}` maps to any table, a callback whose return is optional stays required, the event name aliases list their events again, and `lljson.null_` emits as `lljson.null`. breaking: getfenv, setfenv, loadstring, collectgarbage, graphheap and graphuserheap are no longer declared, since SLua removed them or runs them only locally
