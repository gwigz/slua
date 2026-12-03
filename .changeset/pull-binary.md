---
"@gwigz/slua-viewer-client": patch
---

`pull` writes base64 content as raw bytes instead of decoding it as UTF-8, and its JSON result says which encoding `content` uses
