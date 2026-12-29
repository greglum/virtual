import { expect, test, vi } from 'vitest'
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  windowScroll,
} from '../src/index'

// ─── elementScroll / windowScroll public exports ─────────────────────────────

function makeBaseInstance(scrollEl: any, opts: any = {}) {
  return {
    scrollElement: scrollEl,
    options: {
      horizontal: false,
      ...opts,
    },
  } as any
}

test('elementScroll: calls scrollTo with top + behavior on the scroll element', () => {
  const scrollTo = vi.fn()
  const scrollEl = { scrollTo }
  elementScroll(100, { behavior: 'smooth' }, makeBaseInstance(scrollEl) as any)
  expect(scrollTo).toHaveBeenCalledWith({ top: 100, behavior: 'smooth' })
})

test('elementScroll: applies adjustments offset', () => {
  const scrollTo = vi.fn()
  const scrollEl = { scrollTo }
  elementScroll(
    100,
    { adjustments: 50, behavior: 'auto' },
    makeBaseInstance(scrollEl) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ top: 150, behavior: 'auto' })
})

test('elementScroll: uses left when horizontal is true', () => {
  const scrollTo = vi.fn()
  const scrollEl = { scrollTo }
  elementScroll(
    100,
    { behavior: 'auto' },
    makeBaseInstance(scrollEl, { horizontal: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ left: 100, behavior: 'auto' })
})

// In a right-to-left element scrollLeft runs from 0 down to negative values,
// which is why observeElementOffset negates it under isRtl. The write has to
// convert back, or the browser clamps the positive value to 0.
test.each([
  { adjustments: 0, left: -100 },
  { adjustments: 25, left: -125 },
  { adjustments: -25, left: -75 },
])(
  'elementScroll: writes a negative left when horizontal and isRtl (adjustments: $adjustments)',
  ({ adjustments, left }) => {
    const scrollEl = document.createElement('div')
    const scrollTo = vi.fn()
    scrollEl.scrollTo = scrollTo
    elementScroll(
      100,
      { adjustments, behavior: 'auto' },
      makeBaseInstance(scrollEl, { horizontal: true, isRtl: true }) as any,
    )
    expect(scrollTo).toHaveBeenCalledWith({ left, behavior: 'auto' })
  },
)

test('elementScroll: isRtl does not change a vertical write', () => {
  const scrollEl = document.createElement('div')
  const scrollTo = vi.fn()
  scrollEl.scrollTo = scrollTo
  elementScroll(
    100,
    { behavior: 'auto' },
    makeBaseInstance(scrollEl, { horizontal: false, isRtl: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ top: 100, behavior: 'auto' })
})

test('elementScroll: reading back its own RTL write gives the written offset', () => {
  const scrollEl = document.createElement('div')
  scrollEl.scrollTo = ((options: ScrollToOptions) => {
    // A dir="rtl" scroller clamps scrollLeft to [-(scrollWidth - clientWidth), 0].
    scrollEl.scrollLeft = Math.min(0, Math.max(-9500, options.left!))
    scrollEl.dispatchEvent(new Event('scroll'))
  }) as typeof scrollEl.scrollTo
  const instance = makeObserveInstance(scrollEl, {
    horizontal: true,
    isRtl: true,
  })
  const cb = vi.fn()
  const cleanup = observeElementOffset(instance as any, cb)

  elementScroll(5000, { behavior: 'auto' }, instance as any)

  expect(scrollEl.scrollLeft).toBe(-5000)
  expect(cb).toHaveBeenLastCalledWith(5000, true)
  cleanup?.()
})

test('windowScroll: calls scrollTo with top + behavior on the window', () => {
  const scrollTo = vi.fn()
  const win = { scrollTo }
  windowScroll(250, { behavior: 'smooth' }, makeBaseInstance(win) as any)
  expect(scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'smooth' })
})

test('windowScroll: applies adjustments + horizontal', () => {
  const scrollTo = vi.fn()
  const win = { scrollTo }
  windowScroll(
    250,
    { adjustments: -10, behavior: 'auto' },
    makeBaseInstance(win, { horizontal: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ left: 240, behavior: 'auto' })
})

// A window in a dir="rtl" document scrolls like an RTL element: scrollX is 0
// at the start and negative towards the end.
test.each([
  { adjustments: 0, left: -250 },
  { adjustments: -10, left: -240 },
])(
  'windowScroll: writes a negative left when horizontal and isRtl (adjustments: $adjustments)',
  ({ adjustments, left }) => {
    const scrollTo = vi.fn()
    const win = { scrollTo }
    windowScroll(
      250,
      { adjustments, behavior: 'auto' },
      makeBaseInstance(win, { horizontal: true, isRtl: true }) as any,
    )
    expect(scrollTo).toHaveBeenCalledWith({ left, behavior: 'auto' })
  },
)

test('windowScroll: isRtl does not change a vertical write', () => {
  const scrollTo = vi.fn()
  const win = { scrollTo }
  windowScroll(
    250,
    { behavior: 'auto' },
    makeBaseInstance(win, { horizontal: false, isRtl: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'auto' })
})

test('elementScroll / windowScroll: no-op when scrollElement is null', () => {
  expect(() =>
    elementScroll(100, {}, makeBaseInstance(null) as any),
  ).not.toThrow()
  expect(() =>
    windowScroll(100, {}, makeBaseInstance(null) as any),
  ).not.toThrow()
})

// ─── observeElementOffset / observeWindowOffset ──────────────────────────────

function makeObserveInstance(
  element: any,
  opts: {
    horizontal?: boolean
    isRtl?: boolean
    useScrollendEvent?: boolean
    isScrollingResetDelay?: number
  } = {},
  targetWindow: any = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  },
) {
  return {
    scrollElement: element,
    targetWindow,
    options: {
      horizontal: false,
      isRtl: false,
      useScrollendEvent: false,
      isScrollingResetDelay: 150,
      ...opts,
    },
  } as any
}

test('observeElementOffset: returns undefined when scrollElement is null', () => {
  const cb = vi.fn()
  expect(
    observeElementOffset(makeObserveInstance(null) as any, cb),
  ).toBeUndefined()
  expect(cb).not.toHaveBeenCalled()
})

test('observeElementOffset: attaches scroll listener and fires callback with scrollTop', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const el: any = {
    scrollTop: 50,
    scrollLeft: 0,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  const cleanup = observeElementOffset(makeObserveInstance(el) as any, cb)
  expect(listeners.has('scroll')).toBe(true)
  // No scrollend listener by default
  expect(listeners.has('scrollend')).toBe(false)
  // Trigger scroll
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(50, true)
  cleanup?.()
  expect(listeners.has('scroll')).toBe(false)
})

test('observeElementOffset: fallback reads offset after programmatic changes', () => {
  vi.useFakeTimers()
  try {
    const cb = vi.fn()
    const listeners = new Map<string, EventListener>()
    const el: any = {
      scrollTop: 50,
      scrollLeft: 0,
      addEventListener: (name: string, fn: any) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    }
    observeElementOffset(makeObserveInstance(el) as any, cb)

    listeners.get('scroll')!({} as Event)
    el.scrollTop = 125
    vi.advanceTimersByTime(150)

    expect(cb).toHaveBeenLastCalledWith(125, false)
  } finally {
    vi.useRealTimers()
  }
})

// ─── cleanup resets the scroll flags ─────────────────────────────────────────
// The cancelled debounce is the only writer of `isScrolling = false`, and
// `cleanup()` also runs while the instance stays alive (element swap,
// `enabled: false`), so it has to reset the flags itself.

const makeScrollFlagsVirtualizer = () => {
  const MockResizeObserver = vi.fn(function () {
    return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
  })
  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    ResizeObserver: MockResizeObserver,
  }
  const makeElement = () =>
    ({
      scrollTop: 0,
      scrollLeft: 0,
      scrollWidth: 1000,
      scrollHeight: 5000,
      offsetWidth: 400,
      offsetHeight: 600,
      ownerDocument: { defaultView: mockWindow },
    }) as unknown as HTMLDivElement

  const first = makeElement()
  const second = makeElement()
  let element: HTMLDivElement | null = first
  let emit: ((offset: number, isScrolling: boolean) => void) | null = null

  const virtualizer = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => element,
    scrollToFn: vi.fn(),
    observeElementRect: (_instance, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      emit = cb
      return () => {}
    },
  })

  virtualizer._willUpdate()

  // Mid-scroll: this is the state the debounce used to clear on its own.
  emit!(500, true)

  return {
    virtualizer,
    swapElement: () => {
      element = second
      virtualizer._willUpdate()
    },
    disable: () => {
      element = null
      virtualizer._willUpdate()
    },
  }
}

test('cleanup resets the scroll flags when the scroll element is swapped', () => {
  const { virtualizer, swapElement } = makeScrollFlagsVirtualizer()

  expect(virtualizer.isScrolling).toBe(true)

  swapElement()

  expect(virtualizer.isScrolling).toBe(false)
  expect(virtualizer.scrollDirection).toBe(null)
})

test('cleanup resets the scroll flags when the scroll element goes away', () => {
  const { virtualizer, disable } = makeScrollFlagsVirtualizer()

  expect(virtualizer.isScrolling).toBe(true)

  disable()

  expect(virtualizer.isScrolling).toBe(false)
  expect(virtualizer.scrollDirection).toBe(null)
})

test('cleanup resets the scroll flags on unmount', () => {
  const { virtualizer } = makeScrollFlagsVirtualizer()

  expect(virtualizer.isScrolling).toBe(true)

  virtualizer._didMount()()

  expect(virtualizer.isScrolling).toBe(false)
  expect(virtualizer.scrollDirection).toBe(null)
})

test('observeElementOffset: cleanup drops the queued isScrolling reset', () => {
  vi.useFakeTimers()
  try {
    const cb = vi.fn()
    const listeners = new Map<string, EventListener>()
    const el: any = {
      scrollTop: 50,
      scrollLeft: 0,
      addEventListener: (name: string, fn: any) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    }
    const cleanup = observeElementOffset(makeObserveInstance(el) as any, cb)

    // Each scroll arms a debounce that resets isScrolling to false.
    listeners.get('scroll')!({} as Event)
    expect(cb).toHaveBeenCalledWith(50, true)
    cb.mockClear()

    // Tearing down inside that window must not leave the reset queued —
    // it would arrive after the consumer stopped listening.
    cleanup?.()
    vi.advanceTimersByTime(1000)

    expect(cb).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

test('observeElementOffset: reads scrollLeft + applies isRtl when horizontal', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const el: any = {
    scrollTop: 0,
    scrollLeft: 80,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  observeElementOffset(
    makeObserveInstance(el, { horizontal: true, isRtl: true }) as any,
    cb,
  )
  listeners.get('scroll')!({} as Event)
  // isRtl flips sign
  expect(cb).toHaveBeenCalledWith(-80, true)
})

test('observeWindowOffset: returns undefined when scrollElement is null', () => {
  const cb = vi.fn()
  expect(
    observeWindowOffset(makeObserveInstance(null) as any, cb),
  ).toBeUndefined()
})

test('observeWindowOffset: attaches scroll listener and fires callback with scrollY', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const win: any = {
    scrollX: 0,
    scrollY: 120,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  const cleanup = observeWindowOffset(makeObserveInstance(win) as any, cb)
  expect(listeners.has('scroll')).toBe(true)
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(120, true)
  cleanup?.()
  expect(listeners.has('scroll')).toBe(false)
})

test('observeWindowOffset: reads scrollX when horizontal', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const win: any = {
    scrollX: 75,
    scrollY: 0,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  observeWindowOffset(makeObserveInstance(win, { horizontal: true }) as any, cb)
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(75, true)
})

test('observeWindowOffset: reads scrollX + applies isRtl when horizontal', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const win: any = {
    scrollX: -75,
    scrollY: 0,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  observeWindowOffset(
    makeObserveInstance(win, { horizontal: true, isRtl: true }) as any,
    cb,
  )
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(75, true)
})

// ─── observeWindowRect / window scrollbar viewport ───────────────────────────

function createMockWindow(opts: {
  innerWidth: number
  innerHeight: number
  clientWidth?: number
  clientHeight?: number
  scrollWidth?: number
  scrollHeight?: number
  compatMode?: string
  withDocument?: boolean
  withVisualViewport?: boolean
  visualViewport?: unknown
  elementFromPoint?: (x: number, y: number) => unknown
}) {
  const listeners = new Map<string, Set<EventListener>>()
  const vvListeners = new Map<string, Set<EventListener>>()
  const rafs: Array<FrameRequestCallback> = []
  const timers = new Map<number, () => void>()
  let nextTimerId = 1

  const addTo =
    (map: Map<string, Set<EventListener>>) =>
    (name: string, fn: EventListener) => {
      let set = map.get(name)
      if (!set) {
        set = new Set()
        map.set(name, set)
      }
      set.add(fn)
    }
  const removeFrom =
    (map: Map<string, Set<EventListener>>) =>
    (name: string, fn: EventListener) => {
      map.get(name)?.delete(fn)
    }
  const dispatchOn =
    (map: Map<string, Set<EventListener>>) => (name: string) => {
      map.get(name)?.forEach((fn) => fn({} as Event))
    }

  const docEl = {
    clientWidth: opts.clientWidth ?? 0,
    clientHeight: opts.clientHeight ?? 0,
    scrollWidth: opts.scrollWidth ?? opts.innerWidth,
    scrollHeight: opts.scrollHeight ?? opts.innerHeight,
  }

  const win: any = {
    innerWidth: opts.innerWidth,
    innerHeight: opts.innerHeight,
    scrollX: 0,
    scrollY: 0,
    addEventListener: addTo(listeners),
    removeEventListener: removeFrom(listeners),
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      rafs.push(cb)
      return rafs.length
    },
    cancelAnimationFrame: () => {},
    performance: { now: () => 0 },
    setTimeout: (fn: () => void) => {
      const id = nextTimerId++
      timers.set(id, fn)
      return id
    },
    clearTimeout: (id: number) => {
      timers.delete(id)
    },
    ResizeObserver: vi.fn(function () {
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
    }),
  }

  if (opts.withDocument !== false) {
    win.document = {
      compatMode: opts.compatMode ?? 'CSS1Compat',
      documentElement: docEl,
      ...(opts.elementFromPoint
        ? { elementFromPoint: opts.elementFromPoint }
        : {}),
    }
  }

  if ('visualViewport' in opts) {
    win.visualViewport = opts.visualViewport
  } else if (opts.withVisualViewport) {
    win.visualViewport = {
      addEventListener: addTo(vvListeners),
      removeEventListener: removeFrom(vvListeners),
    }
  }

  win.window = win

  return {
    win,
    docEl,
    listeners,
    vvListeners,
    dispatch: dispatchOn(listeners),
    dispatchVisualViewport: dispatchOn(vvListeners),
    flushRafs: () => {
      for (let i = 0; i < 10 && (rafs.length > 0 || timers.size > 0); i++) {
        rafs.splice(0).forEach((cb) => cb(0))
        const pending = [...timers.values()]
        timers.clear()
        pending.forEach((fn) => fn())
      }
    },
  }
}

test('observeWindowRect: returns undefined when scrollElement is null', () => {
  const cb = vi.fn()
  expect(
    observeWindowRect(makeObserveInstance(null) as any, cb),
  ).toBeUndefined()
  expect(cb).not.toHaveBeenCalled()
})

test('observeWindowRect: excludes classic scrollbars in standards mode and updates on resize', () => {
  const { win, docEl, listeners, dispatch } = createMockWindow({
    innerWidth: 800,
    innerHeight: 600,
    clientWidth: 784,
    clientHeight: 584,
  })
  const cb = vi.fn()
  const cleanup = observeWindowRect(makeObserveInstance(win) as any, cb)

  expect(cb).toHaveBeenLastCalledWith({ width: 784, height: 584 })
  expect(listeners.get('resize')?.size).toBe(1)

  win.innerWidth = 900
  win.innerHeight = 700
  docEl.clientWidth = 884
  docEl.clientHeight = 684
  dispatch('resize')
  expect(cb).toHaveBeenLastCalledWith({ width: 884, height: 684 })

  cleanup?.()
  expect(listeners.get('resize')?.size).toBe(0)
  cb.mockClear()
  dispatch('resize')
  expect(cb).not.toHaveBeenCalled()
})

test('observeWindowRect: refreshes when a classic scrollbar toggles via visualViewport resize', () => {
  const { win, docEl, vvListeners, dispatchVisualViewport } = createMockWindow({
    innerWidth: 800,
    innerHeight: 600,
    clientWidth: 800,
    clientHeight: 600,
    scrollWidth: 2000,
    scrollHeight: 5000,
    withVisualViewport: true,
  })
  const virtualizer = new Virtualizer<Window, HTMLDivElement>({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => win,
    scrollToFn: vi.fn(),
    observeElementRect: observeWindowRect,
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
    },
  })
  const cleanup = virtualizer._didMount()
  virtualizer._willUpdate()

  expect(virtualizer.scrollRect).toEqual({ width: 800, height: 600 })
  expect(virtualizer.getOffsetForIndex(20, 'end')?.[0]).toBe(450)
  expect(vvListeners.get('resize')?.size).toBe(1)

  // A classic horizontal scrollbar appears without firing window resize.
  docEl.clientWidth = 784
  docEl.clientHeight = 584
  dispatchVisualViewport('resize')

  expect(virtualizer.scrollRect).toEqual({ width: 784, height: 584 })
  expect(virtualizer.getOffsetForIndex(20, 'end')?.[0]).toBe(466)

  // Unchanged viewport dimensions (e.g. pinch-zoom) do not trigger redundant updates.
  const onChange = vi.fn()
  virtualizer.setOptions({ ...virtualizer.options, onChange })
  dispatchVisualViewport('resize')
  expect(onChange).not.toHaveBeenCalled()

  cleanup()
  expect(vvListeners.get('resize')?.size).toBe(0)
})

test.each([
  {
    name: 'quirks mode (BackCompat)',
    opts: {
      innerWidth: 800,
      innerHeight: 600,
      clientWidth: 784,
      clientHeight: 5000,
      compatMode: 'BackCompat',
    },
    expected: { width: 800, height: 600 },
  },
  {
    name: 'jsdom zero client dimensions',
    opts: {
      innerWidth: 1024,
      innerHeight: 768,
      clientWidth: 0,
      clientHeight: 0,
      compatMode: 'CSS1Compat',
    },
    expected: { width: 1024, height: 768 },
  },
  {
    name: 'minimal mock window without document',
    opts: {
      innerWidth: 800,
      innerHeight: 600,
      withDocument: false,
    },
    expected: { width: 800, height: 600 },
  },
  {
    name: 'innerHeight smaller than clientHeight',
    opts: {
      innerWidth: 800,
      innerHeight: 520,
      clientWidth: 800,
      clientHeight: 600,
      compatMode: 'CSS1Compat',
    },
    expected: { width: 800, height: 520 },
  },
  {
    name: 'overlay scrollbars where client matches inner',
    opts: {
      innerWidth: 800,
      innerHeight: 600,
      clientWidth: 800,
      clientHeight: 600,
      compatMode: 'CSS1Compat',
    },
    expected: { width: 800, height: 600 },
  },
])(
  'observeWindowRect: preserves innerWidth/innerHeight fallback for $name',
  ({ opts, expected }) => {
    const { win } = createMockWindow(opts)
    const cb = vi.fn()
    const cleanup = observeWindowRect(makeObserveInstance(win) as any, cb)
    expect(cb).toHaveBeenCalledWith(expected)
    cleanup?.()
  },
)

function setupScrollbarWindow(opts: {
  horizontal?: boolean
  isRtl?: boolean
  count?: number
  compatMode?: string
  clientWidth?: number
  clientHeight?: number
  anchorTo?: 'start' | 'end'
}) {
  const horizontal = opts.horizontal ?? false
  const isRtl = opts.isRtl ?? false
  const count = opts.count ?? (horizontal ? 40 : 100)
  const itemSize = 50
  const totalSize = count * itemSize
  const { win, docEl, dispatch, flushRafs } = createMockWindow({
    innerWidth: 800,
    innerHeight: 600,
    clientWidth: opts.clientWidth ?? 784,
    clientHeight: opts.clientHeight ?? 584,
    scrollWidth: horizontal ? totalSize : 784,
    scrollHeight: horizontal ? 584 : totalSize,
    compatMode: opts.compatMode ?? 'CSS1Compat',
  })

  const trueMaxX = () =>
    opts.compatMode === 'BackCompat'
      ? docEl.scrollWidth - win.innerWidth
      : docEl.scrollWidth - docEl.clientWidth
  const trueMaxY = () =>
    opts.compatMode === 'BackCompat'
      ? docEl.scrollHeight - win.innerHeight
      : docEl.scrollHeight - docEl.clientHeight

  win.scrollTo = ({ top, left }: ScrollToOptions) => {
    if (typeof top === 'number') {
      win.scrollY = Math.max(0, Math.min(top, trueMaxY()))
    }
    if (typeof left === 'number') {
      win.scrollX = isRtl
        ? Math.min(0, Math.max(left, -trueMaxX()))
        : Math.max(0, Math.min(left, trueMaxX()))
    }
    win.requestAnimationFrame(() => dispatch('scroll'))
  }

  const virtualizer = new Virtualizer<Window, HTMLDivElement>({
    count,
    horizontal,
    isRtl,
    anchorTo: opts.anchorTo,
    estimateSize: () => itemSize,
    getScrollElement: () => win,
    scrollToFn: windowScroll,
    observeElementRect: observeWindowRect,
    observeElementOffset: observeWindowOffset,
    onChange: (inst) => {
      if (horizontal) {
        docEl.scrollWidth = inst.getTotalSize()
      } else {
        docEl.scrollHeight = inst.getTotalSize()
      }
    },
  })
  const cleanup = virtualizer._didMount()
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()
  flushRafs()

  return {
    virtualizer,
    win,
    docEl,
    dispatch,
    flushRafs,
    trueMaxX,
    trueMaxY,
    cleanup,
  }
}

test('window scrollbar: vertical scrollToEnd, align end, and overscroll check exclude 16px scrollbar', async () => {
  const { virtualizer, win, docEl, dispatch, flushRafs, cleanup } =
    setupScrollbarWindow({ anchorTo: 'end' })

  // scrollToIndex(..., { align: 'end' }) leaves item 20 flush above the 16px scrollbar.
  expect(virtualizer.getOffsetForIndex(20, 'end')?.[0]).toBe(1050 - 584)

  // scrollToEnd lands at the true bottom (5000 - 584 = 4416), not 4400.
  let settled: boolean | null = null
  virtualizer.scrollToEnd({
    onSettled: (ok) => {
      settled = ok
    },
  })
  flushRafs()
  await Promise.resolve()

  expect(win.scrollY).toBe(4416)
  expect(settled).toBe(true)
  expect(virtualizer.isAtEnd()).toBe(true)
  expect(virtualizer.getDistanceFromEnd()).toBe(0)

  // Scrolling natively to the true bottom must not trip overscroll or hold an end-anchored growth.
  win.scrollY = 4416
  dispatch('scroll')
  expect((virtualizer as any)._reportedOverscroll).toBe(false)

  virtualizer.resizeItem(99, 150)
  docEl.scrollHeight = virtualizer.getTotalSize()
  expect((virtualizer as any)._holdOffset).toBe(0)

  cleanup()
})

test('window scrollbar: horizontal LTR scrollToEnd, align end, and overscroll check exclude 16px scrollbar', async () => {
  const { virtualizer, win, dispatch, flushRafs, cleanup } =
    setupScrollbarWindow({ horizontal: true })

  expect(virtualizer.getOffsetForIndex(20, 'end')?.[0]).toBe(1050 - 784)

  let settled: boolean | null = null
  virtualizer.scrollToEnd({
    onSettled: (ok) => {
      settled = ok
    },
  })
  flushRafs()
  await Promise.resolve()

  expect(win.scrollX).toBe(1216)
  expect(settled).toBe(true)
  expect(virtualizer.isAtEnd()).toBe(true)
  expect(virtualizer.getDistanceFromEnd()).toBe(0)

  win.scrollX = 1216
  dispatch('scroll')
  expect((virtualizer as any)._reportedOverscroll).toBe(false)

  cleanup()
})

test('window scrollbar: horizontal RTL scrollToEnd, align end, and overscroll check exclude 16px scrollbar', async () => {
  const { virtualizer, win, dispatch, flushRafs, cleanup } =
    setupScrollbarWindow({ horizontal: true, isRtl: true })

  expect(virtualizer.getOffsetForIndex(20, 'end')?.[0]).toBe(1050 - 784)

  let settled: boolean | null = null
  virtualizer.scrollToEnd({
    onSettled: (ok) => {
      settled = ok
    },
  })
  flushRafs()
  await Promise.resolve()

  expect(win.scrollX).toBe(-1216)
  expect(settled).toBe(true)
  expect(virtualizer.isAtEnd()).toBe(true)
  expect(virtualizer.getDistanceFromEnd()).toBe(0)

  win.scrollX = -1216
  dispatch('scroll')
  expect((virtualizer as any)._reportedOverscroll).toBe(false)

  cleanup()
})

test('window scrollbar: quirks mode preserves innerHeight so inflated documentElement.clientHeight does not zero max scroll', async () => {
  const { virtualizer, win, flushRafs, cleanup } = setupScrollbarWindow({
    compatMode: 'BackCompat',
    clientWidth: 784,
    clientHeight: 5000,
  })

  let settled: boolean | null = null
  virtualizer.scrollToEnd({
    onSettled: (ok) => {
      settled = ok
    },
  })
  flushRafs()
  await Promise.resolve()

  expect(virtualizer.scrollRect).toEqual({ width: 800, height: 600 })
  expect(win.scrollY).toBe(4400)
  expect(settled).toBe(true)
  expect(virtualizer.isAtEnd()).toBe(true)

  cleanup()
})

test('observeWindowRect: keeps innerWidth/innerHeight on mobile viewport expansion and initial-scale rounding', async () => {
  // Mobile Chromium layout-viewport expansion: 390x844 ICB expanded to 600x1299 for 600x5000 content.
  const expanded = createMockWindow({
    innerWidth: 600,
    innerHeight: 1299,
    clientWidth: 390,
    clientHeight: 844,
    scrollWidth: 600,
    scrollHeight: 5000,
    elementFromPoint: (x, y) =>
      x >= 0 && x < 600 && y >= 0 && y < 1299 ? ({} as Element) : null,
  })
  expanded.win.scrollTo = ({ top }: ScrollToOptions) => {
    if (typeof top === 'number') {
      expanded.win.scrollY = Math.max(0, Math.min(top, 5000 - 1299))
    }
    expanded.win.requestAnimationFrame(() => expanded.dispatch('scroll'))
  }

  const virtualizer = new Virtualizer<Window, HTMLDivElement>({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => expanded.win,
    scrollToFn: windowScroll,
    observeElementRect: observeWindowRect,
    observeElementOffset: observeWindowOffset,
  })
  const cleanup = virtualizer._didMount()
  virtualizer._willUpdate()

  expect(virtualizer.scrollRect).toEqual({ width: 600, height: 1299 })
  expect((virtualizer as any)._elementMaxScrollOffset()).toBe(3701)

  let settled: boolean | null = null
  virtualizer.scrollToEnd({
    onSettled: (ok) => {
      settled = ok
    },
  })
  expanded.flushRafs()
  await Promise.resolve()

  expect(expanded.win.scrollY).toBe(3701)
  expect(settled).toBe(true)
  expect(virtualizer.isAtEnd()).toBe(true)
  expect(virtualizer.getDistanceFromEnd()).toBe(0)
  cleanup()

  // Fractional initial-scale=0.75 rounding (1126 vs 1125): boundary point is inside layout viewport.
  const scaled = createMockWindow({
    innerWidth: 520,
    innerHeight: 1126,
    clientWidth: 520,
    clientHeight: 1125,
    scrollWidth: 520,
    scrollHeight: 5000,
    elementFromPoint: (x, y) =>
      x >= 0 && x < 520 && y >= 0 && y < 1126 ? ({} as Element) : null,
  })
  const scaledCb = vi.fn()
  const scaledCleanup = observeWindowRect(
    makeObserveInstance(scaled.win) as any,
    scaledCb,
  )
  expect(scaledCb).toHaveBeenCalledWith({ width: 520, height: 1126 })
  scaledCleanup?.()

  // Classic scrollbar with elementFromPoint: boundary point falls on scrollbar and returns null.
  const classic = createMockWindow({
    innerWidth: 800,
    innerHeight: 600,
    clientWidth: 784,
    clientHeight: 584,
    elementFromPoint: (x, y) =>
      x >= 0 && x < 784 && y >= 0 && y < 584 ? ({} as Element) : null,
  })
  const classicCb = vi.fn()
  const classicCleanup = observeWindowRect(
    makeObserveInstance(classic.win) as any,
    classicCb,
  )
  expect(classicCb).toHaveBeenCalledWith({ width: 784, height: 584 })
  classicCleanup?.()
})

test('observeWindowRect: deduplicates direct observer callbacks independently of instance.scrollRect', () => {
  const { win, docEl, dispatch, dispatchVisualViewport } = createMockWindow({
    innerWidth: 800,
    innerHeight: 600,
    clientWidth: 800,
    clientHeight: 600,
    withVisualViewport: true,
  })
  const instance = makeObserveInstance(win)
  // instance.scrollRect is unset (null/undefined) and cb never mutates it.
  const cb = vi.fn()
  const cleanup = observeWindowRect(instance as any, cb)

  expect(cb).toHaveBeenCalledTimes(1)
  expect(cb).toHaveBeenLastCalledWith({ width: 800, height: 600 })

  // Pinch-zoom fires visualViewport resize without changing layout rect -> no extra callback.
  cb.mockClear()
  dispatchVisualViewport('resize')
  expect(cb).not.toHaveBeenCalled()

  // Normal window resize fires window resize then visualViewport resize -> single callback.
  win.innerWidth = 900
  win.innerHeight = 700
  docEl.clientWidth = 900
  docEl.clientHeight = 700
  dispatch('resize')
  dispatchVisualViewport('resize')
  expect(cb).toHaveBeenCalledTimes(1)
  expect(cb).toHaveBeenLastCalledWith({ width: 900, height: 700 })

  // Classic scrollbar toggle fires visualViewport resize alone -> single callback, then deduplicated.
  cb.mockClear()
  docEl.clientWidth = 884
  docEl.clientHeight = 684
  dispatchVisualViewport('resize')
  dispatchVisualViewport('resize')
  expect(cb).toHaveBeenCalledTimes(1)
  expect(cb).toHaveBeenLastCalledWith({ width: 884, height: 684 })

  cleanup?.()

  // A callback that mutates the received rect object must not corrupt deduplication.
  const mutating = createMockWindow({
    innerWidth: 800,
    innerHeight: 600,
    clientWidth: 800,
    clientHeight: 600,
    withVisualViewport: true,
  })
  const mutatingCb = vi.fn((rect: { width: number; height: number }) => {
    rect.height -= 56
  })
  const cleanupMutating = observeWindowRect(
    makeObserveInstance(mutating.win) as any,
    mutatingCb,
  )
  mutatingCb.mockClear()

  // Pinch-zoom leaves layout rect unchanged -> 0 callbacks despite mutation.
  mutating.dispatchVisualViewport('resize')
  mutating.dispatchVisualViewport('resize')
  mutating.dispatchVisualViewport('resize')
  expect(mutatingCb).not.toHaveBeenCalled()

  // Normal window resize + visualViewport resize -> 1 callback despite mutation.
  mutating.win.innerWidth = 900
  mutating.win.innerHeight = 700
  mutating.docEl.clientWidth = 900
  mutating.docEl.clientHeight = 700
  mutating.dispatch('resize')
  mutating.dispatchVisualViewport('resize')
  expect(mutatingCb).toHaveBeenCalledTimes(1)

  // Subtracting 16px inside cb must not suppress a genuine 16px scrollbar inset.
  const scrollbarMutating = createMockWindow({
    innerWidth: 800,
    innerHeight: 600,
    clientWidth: 800,
    clientHeight: 600,
    withVisualViewport: true,
  })
  const sbCb = vi.fn((rect: { width: number; height: number }) => {
    rect.height -= 16
  })
  const cleanupSb = observeWindowRect(
    makeObserveInstance(scrollbarMutating.win) as any,
    sbCb,
  )
  sbCb.mockClear()
  scrollbarMutating.docEl.clientHeight = 584
  scrollbarMutating.dispatchVisualViewport('resize')
  expect(sbCb).toHaveBeenCalledTimes(1)

  cleanupMutating?.()
  cleanupSb?.()
})

test.each([
  { name: 'empty object', visualViewport: {} },
  {
    name: 'missing removeEventListener',
    visualViewport: { addEventListener: vi.fn() },
  },
  {
    name: 'missing addEventListener',
    visualViewport: { removeEventListener: vi.fn() },
  },
])(
  'observeWindowRect: tolerates partial visualViewport mock ($name) without throwing or leaking window listener',
  ({ visualViewport }) => {
    const { win, docEl, listeners, dispatch } = createMockWindow({
      innerWidth: 800,
      innerHeight: 600,
      clientWidth: 784,
      clientHeight: 584,
      visualViewport,
    })
    const cb = vi.fn()
    const cleanup = observeWindowRect(makeObserveInstance(win) as any, cb)

    expect(cb).toHaveBeenCalledWith({ width: 784, height: 584 })
    expect(listeners.get('resize')?.size).toBe(1)
    if ('addEventListener' in visualViewport) {
      expect(visualViewport.addEventListener).not.toHaveBeenCalled()
    }

    win.innerWidth = 900
    docEl.clientWidth = 884
    dispatch('resize')
    expect(cb).toHaveBeenLastCalledWith({ width: 884, height: 584 })

    expect(() => cleanup?.()).not.toThrow()
    expect(listeners.get('resize')?.size).toBe(0)
  },
)
