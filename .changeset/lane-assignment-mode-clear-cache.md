---
'@tanstack/virtual-core': patch
---

Clear cached `laneAssignments` when `laneAssignmentMode` changes so stale index-keyed and item-keyed lane entries do not collide or leak across mode switches.
