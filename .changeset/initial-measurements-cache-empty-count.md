---
'@tanstack/virtual-core': patch
---

Restore multi-lane assignments from `initialMeasurementsCache` when a virtualizer starts with `count: 0` before items arrive. Previously, the first empty `getMeasurements()` call marked `initialMeasurementsCache` as applied while skipping every lane entry (`item.index < 0`), so saved lanes were discarded once `count` became positive.
