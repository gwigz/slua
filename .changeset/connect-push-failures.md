---
"@gwigz/slua-viewer-client": patch
---

connect keeps pushing the rest of a batch when one target throws, pushes a target again when its save failed even if the file didn't change, and only says the item holds uncompiled source when the save went through
