---
"@gwigz/slua-tstl-plugin": patch
---

`replace` and `replaceAll` map to `ll.ReplaceSubString` only with a string search and replacement, `substring` follows JS for negative and reversed literal bounds, and a JSON reviver, replacer or indent reports error 90021 instead of reaching lljson
