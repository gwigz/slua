---
"@gwigz/slua-tstl-plugin": patch
---

foldBitwise no longer writes a `--[[ a | b ]]` comment into the printed text, which could land inside a string or a decimal, and leaves shifts by 32 or more to bit32
