---
"@gwigz/slua-json": patch
---

slencode escapes object keys that start with `!`, large vector and quaternion components keep all their digits, a decoded `__proto__` key stays a plain property, and sldecode reads `!i` integer tags
