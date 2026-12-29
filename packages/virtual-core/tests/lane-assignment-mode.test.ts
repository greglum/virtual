import { describe, expect, test, vi } from 'vitest'
import { Virtualizer } from '../src/index'
import type { VirtualItem, VirtualizerOptions } from '../src/index'

function makeBaseOptions<TKey extends number | string = number>(
  overrides: Partial<VirtualizerOptions<any, any, TKey>> = {},
): VirtualizerOptions<any, any, TKey> {
  return {
    count: 10,
    lanes: 2,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
    ...overrides,
  }
}

describe('laneAssignmentMode switches', () => {
  test("clears stale index lane assignments when switching from 'estimate' to 'measured'", () => {
    const baseOpts = makeBaseOptions({ count: 10, lanes: 2 })
    const virtualizer = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    virtualizer['getMeasurements']()
    expect(virtualizer['laneAssignments'].size).toBe(10)

    virtualizer.resizeItem(0, 300)
    virtualizer.resizeItem(1, 50)
    virtualizer['getMeasurements']()

    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    const switched = virtualizer['getMeasurements']()

    // Compare against a fresh 'measured' instance with the same measured sizes.
    const fresh = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    fresh['getMeasurements']()
    fresh.resizeItem(0, 300)
    fresh.resizeItem(1, 50)
    const expected = fresh['getMeasurements']()

    expect(switched).toEqual(expected)
    expect(virtualizer.getTotalSize()).toBe(fresh.getTotalSize())
    // Only the two measured items remain cached in laneAssignments.
    expect(virtualizer['laneAssignments'].size).toBe(2)
    expect(virtualizer.itemSizeCache.get(0)).toBe(300)
    expect(virtualizer.itemSizeCache.get(1)).toBe(50)
  })

  test("clears stale key lane assignments when switching from 'measured' to 'estimate' with custom numeric keys", () => {
    const ids = [2, 3, 10, 11, 12, 13]
    const baseOpts = makeBaseOptions({
      count: ids.length,
      lanes: 2,
      estimateSize: (i) => (i === 0 ? 300 : 50),
      getItemKey: (i) => ids[i]!,
    })
    const virtualizer = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })

    virtualizer['getMeasurements']()
    // Item 0 (key=2) is placed in lane 0; item 1 (key=3) in lane 1.
    virtualizer.resizeItem(0, 300)
    virtualizer.resizeItem(1, 50)
    expect(virtualizer['laneAssignments'].get(2)).toBe(0)
    expect(virtualizer['laneAssignments'].get(3)).toBe(1)

    // Switch to 'estimate': index 2 (key=10) must not read item 0's stale key 2 -> lane 0.
    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })
    const switched = virtualizer['getMeasurements']()

    const fresh = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })
    const expected = fresh['getMeasurements']()

    expect(switched).toEqual(expected)
    expect(switched[2]!.lane).toBe(1)
    expect(switched[2]!.start).toBe(50)
  })

  test("clears leaked numeric index entries when switching from 'estimate' to 'measured' with string keys", () => {
    const baseOpts = makeBaseOptions<string>({
      count: 100,
      lanes: 2,
      getItemKey: (i) => `row-${i}`,
    })
    const virtualizer = new Virtualizer<any, any, string>({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    virtualizer['getMeasurements']()
    expect(virtualizer['laneAssignments'].size).toBe(100)

    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    virtualizer['getMeasurements']()

    expect(virtualizer['laneAssignments'].size).toBe(0)
  })

  test("retains only measured string keys when switching from 'estimate' to 'measured'", () => {
    const baseOpts = makeBaseOptions<string>({
      count: 20,
      lanes: 2,
      getItemKey: (i) => `row-${i}`,
    })
    const virtualizer = new Virtualizer<any, any, string>({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    virtualizer['getMeasurements']()
    virtualizer.resizeItem(0, 250)
    virtualizer.resizeItem(1, 60)
    virtualizer['getMeasurements']()

    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    const switched = virtualizer['getMeasurements']()

    expect(Array.from(virtualizer['laneAssignments'].keys())).toEqual([
      'row-0',
      'row-1',
    ])
    // Item 2 is unmeasured and balances into shorter lane 1.
    expect(switched[2]!.lane).toBe(1)
    expect(switched[2]!.start).toBe(60)
  })

  test("preserves 'estimate' laneAssignments on estimate -> measured -> estimate toggle without intermediate getMeasurements()", () => {
    const baseOpts = makeBaseOptions({ count: 6, lanes: 2 })
    const virtualizer = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    virtualizer['getMeasurements']()
    virtualizer.resizeItem(0, 300)
    const before = virtualizer['getMeasurements']()
    expect(before[2]!.lane).toBe(0)
    expect(before[2]!.start).toBe(300)

    // Toggle without rebuilding in between.
    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    const after = virtualizer['getMeasurements']()
    expect(after).toEqual(before)
    expect(virtualizer['laneAssignments'].size).toBe(6)
  })

  test('restores initialMeasurementsCache lanes when enabled transitions false -> true with a mode change', () => {
    for (const [fromMode, toMode] of [
      ['estimate', 'measured'],
      ['measured', 'estimate'],
    ] as const) {
      const snapshot: Array<VirtualItem> = [
        { index: 0, key: 0, start: 0, size: 300, end: 300, lane: 0 },
        { index: 1, key: 1, start: 0, size: 50, end: 50, lane: 1 },
        { index: 2, key: 2, start: 300, size: 50, end: 350, lane: 0 },
        { index: 3, key: 3, start: 50, size: 50, end: 100, lane: 1 },
      ]
      const baseOpts = makeBaseOptions({
        count: 4,
        lanes: 2,
        initialMeasurementsCache: snapshot,
      })

      const virtualizer = new Virtualizer({
        ...baseOpts,
        enabled: true,
        laneAssignmentMode: fromMode,
      })
      virtualizer['getMeasurements']()

      virtualizer.setOptions({
        ...baseOpts,
        enabled: false,
        laneAssignmentMode: fromMode,
      })
      expect(virtualizer['getMeasurements']()).toEqual([])

      virtualizer.setOptions({
        ...baseOpts,
        enabled: true,
        laneAssignmentMode: toMode,
      })
      const restored = virtualizer['getMeasurements']()

      // Item 2's snapshot lane (0) must be preserved for the new mode instead
      // of being wiped after initialMeasurementsCache restoration.
      expect(restored[2]!.lane).toBe(0)
      expect(restored[2]!.start).toBe(300)
      expect(virtualizer['laneAssignments'].get(2)).toBe(0)
    }
  })

  test('rebuilds cleanly from index 0 when resizeItem precedes setOptions({ laneAssignmentMode }) before getMeasurements()', () => {
    const baseOpts = makeBaseOptions({ count: 8, lanes: 2 })
    const virtualizer = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    virtualizer['getMeasurements']()
    virtualizer.resizeItem(0, 300)
    virtualizer['getMeasurements']()

    // Resize item 4 (sets pendingMin = 4), then switch mode before getMeasurements().
    virtualizer.resizeItem(4, 120)
    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    const switched = virtualizer['getMeasurements']()

    const fresh = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    fresh['getMeasurements']()
    fresh.resizeItem(0, 300)
    fresh.resizeItem(4, 120)
    const expected = fresh['getMeasurements']()

    expect(switched).toEqual(expected)
    expect(switched[2]!.lane).toBe(1)
    expect(switched[2]!.start).toBe(50)
  })

  test('rebuilds cleanly when setOptions({ laneAssignmentMode }) precedes resizeItem before getMeasurements()', () => {
    const baseOpts = makeBaseOptions({ count: 8, lanes: 2 })
    const virtualizer = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    virtualizer['getMeasurements']()
    virtualizer.resizeItem(0, 300)
    virtualizer.resizeItem(1, 50)
    virtualizer['getMeasurements']()

    // Switch mode, then resize before calling getMeasurements().
    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    virtualizer.resizeItem(4, 120)
    const switched = virtualizer['getMeasurements']()

    const fresh = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    fresh['getMeasurements']()
    fresh.resizeItem(0, 300)
    fresh.resizeItem(1, 50)
    fresh['getMeasurements']()
    fresh.resizeItem(4, 120)
    const expected = fresh['getMeasurements']()

    expect(switched).toEqual(expected)
    expect(switched[2]!.lane).toBe(1)
    expect(switched[2]!.start).toBe(50)
  })

  test('handles resizeItem at estimate immediately after switching to measured before getMeasurements()', () => {
    const baseOpts = makeBaseOptions({ count: 6, lanes: 2 })
    const virtualizer = new Virtualizer({
      ...baseOpts,
      laneAssignmentMode: 'estimate',
    })

    virtualizer['getMeasurements']()
    virtualizer.resizeItem(0, 300)
    virtualizer.resizeItem(1, 50)
    virtualizer['getMeasurements']()

    virtualizer.setOptions({
      ...baseOpts,
      laneAssignmentMode: 'measured',
    })
    // Item 2 measures at its 50px estimate; it should move to lane 1 and cache lane 1.
    virtualizer.resizeItem(2, 50)
    const switched = virtualizer['getMeasurements']()

    expect(switched[2]!.lane).toBe(1)
    expect(switched[2]!.start).toBe(50)
    expect(virtualizer['laneAssignments'].get(2)).toBe(1)
  })
})
