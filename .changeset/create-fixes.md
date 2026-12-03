---
"@gwigz/slua-create": patch
---

new projects install viewer-client ^0.2.1, which has `connect`, the multi template's build writes source maps, and slua-create refuses a directory that already has files unless given `--force`
