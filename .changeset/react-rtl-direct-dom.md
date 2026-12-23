---
'@tanstack/react-virtual': patch
---

Place the rows of a horizontal `isRtl` list from the right edge with `directDomUpdates`. They were placed from the left edge, so the list looked empty. In `'transform'` mode, anchor the rows with `right: 0` instead of `left: 0`. If you mirrored the list yourself, for example with `scaleX(-1)`, remove that.
