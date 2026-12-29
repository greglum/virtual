---
'@tanstack/virtual-core': patch
---

Exclude classic window scrollbars from `observeWindowRect` and window max scroll offset calculations in standards mode so `scrollToEnd`, end alignment, and overscroll detection match the visible viewport.
