import { expect, test, vi } from 'vitest'
import { elementUpdated, fixture, html } from '@open-wc/testing'
import { LitElement, type PropertyValues } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { createRef, ref, type Ref } from 'lit/directives/ref.js'
import type { ReactiveControllerHost } from 'lit'
import {
  VirtualizerController,
  WindowVirtualizerController,
  observeWindowRect,
  windowScroll,
} from '../src'

function createHost() {
  let requestUpdateCount = 0

  const host: ReactiveControllerHost = {
    addController() {},
    removeController() {},
    requestUpdate() {
      requestUpdateCount++
    },
    get updateComplete() {
      return Promise.resolve(true)
    },
  }

  return {
    host,
    get requestUpdateCount() {
      return requestUpdateCount
    },
  }
}

test('constructor options reach the virtualizer', () => {
  const { host } = createHost()
  const estimateSize = () => 50
  const controller = new VirtualizerController(host, {
    count: 10,
    estimateSize,
    getScrollElement: () => null,
  })

  const virtualizer = controller.getVirtualizer()
  expect(virtualizer.options.count).toBe(10)
  expect(virtualizer.options.estimateSize).toBe(estimateSize)
  expect(virtualizer.getTotalSize()).toBe(500)
})

test('setOptions merges partial updates and ignores undefined', () => {
  const { host } = createHost()
  const estimateSize = () => 50
  const controller = new VirtualizerController(host, {
    count: 10,
    estimateSize,
    getScrollElement: () => null,
  })
  const virtualizer = controller.getVirtualizer()

  controller.setOptions({ count: 20, estimateSize: undefined })

  expect(virtualizer.options.count).toBe(20)
  expect(virtualizer.options.estimateSize).toBe(estimateSize)
  expect(virtualizer.getTotalSize()).toBe(1000)

  const nextEstimate = () => 25
  controller.setOptions({ estimateSize: nextEstimate, paddingEnd: 12 })
  expect(virtualizer.options.count).toBe(20)
  expect(virtualizer.options.estimateSize).toBe(nextEstimate)
  expect(virtualizer.options.paddingEnd).toBe(12)
  expect(virtualizer.getTotalSize()).toBe(1012)
})

test('setOptions keeps the user onChange and the host update wrapper', async () => {
  const harness = createHost()
  const calls: Array<boolean> = []
  const controller = new VirtualizerController(harness.host, {
    count: 4,
    estimateSize: () => 25,
    getScrollElement: () => null,
    onChange: (_instance, sync) => {
      calls.push(sync)
    },
  })

  controller.setOptions({ count: 6 })
  controller
    .getVirtualizer()
    .options.onChange?.(controller.getVirtualizer(), true)

  expect(calls).toEqual([true])
  expect(controller.getVirtualizer().options.count).toBe(6)
  expect(controller.getVirtualizer().getTotalSize()).toBe(150)

  await Promise.resolve()
  expect(harness.requestUpdateCount).toBeGreaterThan(0)
})

test('setOptions requests a host update, and not again for the same options', async () => {
  const harness = createHost()
  const controller = new VirtualizerController(harness.host, {
    count: 10,
    estimateSize: () => 50,
    getScrollElement: () => null,
  })

  controller.setOptions({ count: 12 })
  await Promise.resolve()
  const afterChange = harness.requestUpdateCount
  expect(afterChange).toBeGreaterThan(0)

  controller.setOptions({ count: 12 })
  await Promise.resolve()
  expect(harness.requestUpdateCount).toBe(afterChange)
})

test('WindowVirtualizerController.setOptions keeps the window defaults', () => {
  const { host } = createHost()
  const controller = new WindowVirtualizerController(host, {
    count: 2,
    estimateSize: () => 10,
  })
  controller.hostConnected()

  controller.setOptions({ count: 4 })

  const options = controller.getVirtualizer().options
  expect(options.count).toBe(4)
  expect(controller.getVirtualizer().getTotalSize()).toBe(40)
  expect(options.scrollToFn).toBe(windowScroll)
  expect(options.observeElementRect).toBe(observeWindowRect)
  expect(options.getScrollElement()).toBe(window)

  controller.hostDisconnected()
})

test('WindowVirtualizerController seeds a horizontal list from window.scrollX', () => {
  Object.defineProperties(window, {
    scrollX: { configurable: true, value: 300 },
    scrollY: { configurable: true, value: 1000 },
  })
  const { host } = createHost()
  const controller = new WindowVirtualizerController(host, {
    count: 100,
    estimateSize: () => 50,
    horizontal: true,
  })
  try {
    controller.hostConnected()

    const virtualizer = controller.getVirtualizer()
    expect(virtualizer.getVirtualItems()[0]?.index).toBe(5)
    expect(virtualizer.scrollOffset).toBe(300)
  } finally {
    controller.hostDisconnected()
    Object.defineProperties(window, {
      scrollX: { configurable: true, value: 0 },
      scrollY: { configurable: true, value: 0 },
    })
  }
})

test('WindowVirtualizerController seeds from the current axis after re-enabling', () => {
  Object.defineProperties(window, {
    scrollX: { configurable: true, value: 300 },
    scrollY: { configurable: true, value: 1000 },
  })
  const { host } = createHost()
  const controller = new WindowVirtualizerController(host, {
    count: 100,
    estimateSize: () => 50,
  })
  try {
    controller.hostConnected()
    expect(controller.getVirtualizer().scrollOffset).toBe(1000)

    controller.setOptions({ enabled: false })
    controller.setOptions({ horizontal: true })
    controller.setOptions({ enabled: true })

    const virtualizer = controller.getVirtualizer()
    expect(virtualizer.getVirtualItems()[0]?.index).toBe(5)
    expect(virtualizer.scrollOffset).toBe(300)
  } finally {
    controller.hostDisconnected()
    Object.defineProperties(window, {
      scrollX: { configurable: true, value: 0 },
      scrollY: { configurable: true, value: 0 },
    })
  }
})

test('WindowVirtualizerController keeps an explicit initialOffset', () => {
  Object.defineProperties(window, {
    scrollX: { configurable: true, value: 300 },
    scrollY: { configurable: true, value: 1000 },
  })
  const { host } = createHost()
  const controller = new WindowVirtualizerController(host, {
    count: 100,
    estimateSize: () => 50,
    initialOffset: () => 150,
  })
  try {
    controller.hostConnected()

    controller.setOptions({ enabled: false })
    controller.setOptions({ horizontal: true })
    controller.setOptions({ enabled: true })

    expect(controller.getVirtualizer().scrollOffset).toBe(150)
  } finally {
    controller.hostDisconnected()
    Object.defineProperties(window, {
      scrollX: { configurable: true, value: 0 },
      scrollY: { configurable: true, value: 0 },
    })
  }
})

@customElement('test-list-set-options')
class ListSetOptions extends LitElement {
  @property({ type: Number })
  count = 10

  private virtualizerController: VirtualizerController<HTMLDivElement, Element>

  constructor() {
    super()
    this.virtualizerController = new VirtualizerController(this, {
      getScrollElement: () => null,
      count: this.count,
      estimateSize: () => 50,
    })
  }

  protected willUpdate(changed: PropertyValues<this>) {
    if (changed.has('count')) {
      this.virtualizerController.setOptions({ count: this.count })
    }
  }

  updateCount = 0

  protected updated() {
    this.updateCount++
  }

  render() {
    const virtualizer = this.virtualizerController.getVirtualizer()
    return html`<div data-testid="total">${virtualizer.getTotalSize()}</div>`
  }
}

test('a reactive count property updates the rendered total size', async () => {
  const el = await fixture(
    html`<test-list-set-options></test-list-set-options>`,
  )
  await elementUpdated(el)

  // Raising count does not paint a higher index unless the viewport can
  // hold it. The rendered total size is what changes: 10 * 50, then 20 * 50.
  const total = () =>
    el.shadowRoot!.querySelector('[data-testid="total"]')?.textContent

  expect(total()).toBe('500')
  ;(el as ListSetOptions).count = 20
  await elementUpdated(el)

  expect(total()).toBe('1000')
})

test('setOptions from willUpdate does not schedule an extra update', async () => {
  const el = (await fixture(
    html`<test-list-set-options></test-list-set-options>`,
  )) as ListSetOptions
  await elementUpdated(el)

  const before = el.updateCount
  el.count = 30
  await elementUpdated(el)
  await elementUpdated(el)

  expect(el.updateCount).toBe(before + 1)
  expect(
    el.shadowRoot!.querySelector('[data-testid="total"]')?.textContent,
  ).toBe('1500')
})

function createMountedEndAnchoredController(
  initialItems: Array<{ id: string }>,
  options: {
    offset?: number
    followOnAppend?: boolean
    viewportHeight?: number
  } = {},
) {
  const { offset = 0, followOnAppend = false, viewportHeight = 300 } = options
  const harness = createHost()
  let items = initialItems
  const getItemKey = (index: number) => items[index]!.id
  const scrollEl = document.createElement('div')
  const scrollToFn = vi.fn()
  let currentOffset = offset

  Object.defineProperties(scrollEl, {
    clientHeight: { configurable: true, value: viewportHeight },
    scrollHeight: {
      configurable: true,
      get: () => controller.getVirtualizer().getTotalSize(),
    },
    scrollTop: {
      configurable: true,
      get: () => currentOffset,
      set: (value: number) => {
        currentOffset = value
      },
    },
  })

  const controller = new VirtualizerController<HTMLDivElement, Element, string>(
    harness.host,
    {
      count: items.length,
      estimateSize: () => 50,
      getScrollElement: () => scrollEl,
      getItemKey,
      anchorTo: 'end',
      followOnAppend,
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: viewportHeight })
      },
      observeElementOffset: (_instance, cb) => {
        cb(currentOffset, false)
      },
      scrollToFn: (nextOffset, scrollOptions, instance) => {
        currentOffset = nextOffset + (scrollOptions.adjustments ?? 0)
        scrollToFn(nextOffset, scrollOptions, instance)
      },
    },
  )

  controller.hostConnected()
  const virtualizer = controller.getVirtualizer()
  virtualizer.getVirtualItems()

  return {
    harness,
    controller,
    virtualizer,
    getItemKey,
    scrollToFn,
    setItems(nextItems: Array<{ id: string }>) {
      items = nextItems
    },
  }
}

test('setOptions updates same-count ring-buffer append-with-trim when option references stay equal', () => {
  const initial = Array.from({ length: 20 }, (_, i) => ({ id: `m-${i}` }))
  const { harness, controller, virtualizer, getItemKey, scrollToFn, setItems } =
    createMountedEndAnchoredController(initial, {
      offset: 700,
      followOnAppend: true,
    })

  virtualizer.resizeItem(0, 100)
  expect(virtualizer.getTotalSize()).toBe(1050)
  virtualizer.scrollOffset = 750
  scrollToFn.mockClear()

  setItems([...initial.slice(1), { id: 'm-20' }])
  controller.setOptions({ count: 20, getItemKey })

  expect(virtualizer.getTotalSize()).toBe(1000)
  expect(virtualizer.measurementsCache[0]?.key).toBe('m-1')
  expect(virtualizer.measurementsCache[19]?.key).toBe('m-20')
  expect(scrollToFn).toHaveBeenCalled()

  // Calling setOptions again with unchanged items must remain a no-op.
  const updatesAfterChange = harness.requestUpdateCount
  controller.setOptions({ count: 20, getItemKey })
  expect(harness.requestUpdateCount).toBe(updatesAfterChange)

  controller.hostDisconnected()
})

test('setOptions anchors same-count prepend-with-trim when option references stay equal', () => {
  const initial = Array.from({ length: 20 }, (_, i) => ({ id: `m-${i}` }))
  const { controller, virtualizer, getItemKey, scrollToFn, setItems } =
    createMountedEndAnchoredController(initial, {
      offset: 400,
      followOnAppend: true,
    })

  scrollToFn.mockClear()
  setItems([
    { id: 'p-1' },
    { id: 'p-2' },
    { id: 'p-3' },
    ...initial.slice(0, 17),
  ])
  controller.setOptions({ count: 20, getItemKey })

  expect(virtualizer.measurementsCache[0]?.key).toBe('p-1')
  expect(virtualizer.measurementsCache[19]?.key).toBe('m-16')
  expect(virtualizer.scrollOffset).toBe(550)
  expect(scrollToFn).toHaveBeenCalledWith(550, expect.any(Object), virtualizer)

  controller.hostDisconnected()
})

test('setOptions detects single-edge and single-item key changes', () => {
  const { controller, virtualizer, getItemKey, setItems } =
    createMountedEndAnchoredController([{ id: 'a' }, { id: 'b' }, { id: 'c' }])

  // Only index 0 changes.
  setItems([{ id: 'x' }, { id: 'b' }, { id: 'c' }])
  controller.setOptions({ count: 3, getItemKey })
  expect(virtualizer.measurementsCache[0]?.key).toBe('x')

  // Only index count - 1 changes.
  setItems([{ id: 'x' }, { id: 'b' }, { id: 'z' }])
  controller.setOptions({ count: 3, getItemKey })
  expect(virtualizer.measurementsCache[2]?.key).toBe('z')

  // Single-item list key replacement.
  setItems([{ id: 'only-1' }])
  controller.setOptions({ count: 1, getItemKey })
  virtualizer.getVirtualItems()
  expect(virtualizer.measurementsCache[0]?.key).toBe('only-1')

  setItems([{ id: 'only-2' }])
  controller.setOptions({ count: 1, getItemKey })
  expect(virtualizer.measurementsCache[0]?.key).toBe('only-2')

  controller.hostDisconnected()
})

test('WindowVirtualizerController.setOptions detects same-count edge key changes', () => {
  const harness = createHost()
  let items = Array.from({ length: 10 }, (_, i) => ({ id: `w-${i}` }))
  const getItemKey = (index: number) => items[index]!.id
  const controller = new WindowVirtualizerController<Element, string>(
    harness.host,
    {
      count: items.length,
      estimateSize: () => 50,
      getItemKey,
      anchorTo: 'end',
    },
  )

  controller.hostConnected()
  const virtualizer = controller.getVirtualizer()
  virtualizer.getVirtualItems()
  virtualizer.resizeItem(0, 120)
  expect(virtualizer.getTotalSize()).toBe(570)

  items = [...items.slice(1), { id: 'w-10' }]
  controller.setOptions({ count: 10, getItemKey })

  expect(virtualizer.measurementsCache[0]?.key).toBe('w-1')
  expect(virtualizer.measurementsCache[9]?.key).toBe('w-10')
  expect(virtualizer.getTotalSize()).toBe(500)

  const updatesAfterChange = harness.requestUpdateCount
  controller.setOptions({ count: 10, getItemKey })
  expect(harness.requestUpdateCount).toBe(updatesAfterChange)

  controller.hostDisconnected()
})

test('setOptions skips edge key checks when empty, disabled, unmounted, or unmeasured', () => {
  const harness = createHost()
  let items: Array<{ id: string }> = []
  const getItemKey = vi.fn((index: number) => {
    const item = items[index]
    if (!item) throw new Error(`out of bounds: ${index}`)
    return item.id
  })

  const scrollEl = document.createElement('div')
  const controller = new VirtualizerController<HTMLDivElement, Element, string>(
    harness.host,
    {
      count: 0,
      estimateSize: () => 50,
      getScrollElement: () => scrollEl,
      getItemKey,
      anchorTo: 'end',
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: 300 })
      },
      observeElementOffset: (_instance, cb) => {
        cb(0, false)
      },
    },
  )

  controller.hostConnected()
  const virtualizer = controller.getVirtualizer()

  // Empty list: must not call getItemKey(0) or getItemKey(-1) and must not update.
  getItemKey.mockClear()
  const beforeEmpty = harness.requestUpdateCount
  expect(() => controller.setOptions({ count: 0, getItemKey })).not.toThrow()
  expect(getItemKey).not.toHaveBeenCalled()
  expect(harness.requestUpdateCount).toBe(beforeEmpty)

  // Before first getMeasurements() populates cache for new count: no extra update.
  items = [{ id: 'a' }, { id: 'b' }]
  controller.setOptions({ count: 2, getItemKey })
  const beforeMeasure = harness.requestUpdateCount
  controller.setOptions({ count: 2, getItemKey })
  expect(harness.requestUpdateCount).toBe(beforeMeasure)

  // Populate measurements, then disable: unchanged options must not request updates.
  virtualizer.getVirtualItems()
  controller.setOptions({ enabled: false })
  items = [{ id: 'b' }, { id: 'c' }]
  const beforeDisabled = harness.requestUpdateCount
  controller.setOptions({ count: 2, getItemKey })
  expect(harness.requestUpdateCount).toBe(beforeDisabled)

  // Re-enable, measure, then disconnect (scrollElement becomes null): no updates.
  controller.setOptions({ enabled: true })
  virtualizer.getVirtualItems()
  controller.hostDisconnected()
  items = [{ id: 'c' }, { id: 'd' }]
  const beforeDetached = harness.requestUpdateCount
  controller.setOptions({ count: 2, getItemKey })
  expect(harness.requestUpdateCount).toBe(beforeDetached)
})

test('setOptions with default anchorTo:start does not loop on repeated identical calls', () => {
  const harness = createHost()
  let items = [{ id: 'a' }, { id: 'b' }]
  const getItemKey = (index: number) => items[index]!.id
  const scrollEl = document.createElement('div')
  const controller = new VirtualizerController<HTMLDivElement, Element, string>(
    harness.host,
    {
      count: 2,
      estimateSize: () => 50,
      getScrollElement: () => scrollEl,
      getItemKey,
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: 300 })
      },
      observeElementOffset: (_instance, cb) => {
        cb(0, false)
      },
    },
  )

  controller.hostConnected()
  controller.getVirtualizer().getVirtualItems()
  items = [{ id: 'b' }, { id: 'c' }]

  const before = harness.requestUpdateCount
  controller.setOptions({ count: 2, getItemKey })
  expect(harness.requestUpdateCount).toBe(before)

  controller.hostDisconnected()
})

@customElement('test-ring-buffer-list')
class RingBufferList extends LitElement {
  @property({ attribute: false })
  messages: Array<{ id: string }> = Array.from({ length: 10 }, (_, i) => ({
    id: `m-${i}`,
  }))

  @property({ type: String })
  label = 'initial'

  scrollElementRef: Ref<HTMLDivElement> = createRef()

  getItemKey = (index: number) => this.messages[index]!.id

  virtualizerController: VirtualizerController<HTMLDivElement, Element, string>

  updateCount = 0

  constructor() {
    super()
    this.virtualizerController = new VirtualizerController(this, {
      getScrollElement: () => this.scrollElementRef.value ?? null,
      count: this.messages.length,
      estimateSize: () => 50,
      getItemKey: this.getItemKey,
      anchorTo: 'end',
      followOnAppend: true,
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: 200 })
      },
    })
  }

  protected willUpdate() {
    this.virtualizerController.setOptions({
      count: this.messages.length,
      getItemKey: this.getItemKey,
    })
  }

  protected updated() {
    this.updateCount++
  }

  render() {
    const virtualizer = this.virtualizerController.getVirtualizer()
    return html`
      <div ${ref(this.scrollElementRef)}>
        <div data-testid="total">${virtualizer.getTotalSize()}</div>
        <div data-testid="first-key">
          ${virtualizer.measurementsCache[0]?.key ?? ''}
        </div>
        <div data-testid="label">${this.label}</div>
      </div>
    `
  }
}

test('Lit willUpdate applies ring-buffer updates without looping on no-op updates', async () => {
  const el = (await fixture(
    html`<test-ring-buffer-list></test-ring-buffer-list>`,
  )) as RingBufferList
  await elementUpdated(el)
  await elementUpdated(el)

  const virtualizer = el.virtualizerController.getVirtualizer()
  virtualizer.resizeItem(0, 100)
  await elementUpdated(el)
  expect(
    el.shadowRoot!.querySelector('[data-testid="total"]')?.textContent,
  ).toBe('550')

  const updatesBeforeTrim = el.updateCount
  el.messages = [...el.messages.slice(1), { id: 'm-10' }]
  await elementUpdated(el)
  await elementUpdated(el)

  expect(
    el.shadowRoot!.querySelector('[data-testid="total"]')?.textContent,
  ).toBe('500')
  expect(
    el
      .shadowRoot!.querySelector('[data-testid="first-key"]')
      ?.textContent?.trim(),
  ).toBe('m-1')
  expect(el.updateCount).toBe(updatesBeforeTrim + 1)

  // Unrelated property update with unchanged messages does not trigger extra updates.
  const updatesBeforeNoop = el.updateCount
  el.label = 'updated'
  await elementUpdated(el)
  await elementUpdated(el)
  expect(el.updateCount).toBe(updatesBeforeNoop + 1)
})

test('setOptions treats NaN edge keys as equal and preserves signed-zero equality', () => {
  const tracker = createHost()
  const scrollEl = document.createElement('div')
  let keyVal = Number.NaN
  const controller = new VirtualizerController(tracker.host, {
    count: 1,
    anchorTo: 'end',
    getScrollElement: () => scrollEl,
    estimateSize: () => 50,
    getItemKey: () => keyVal,
  })
  controller.hostConnected()
  controller.getVirtualizer().getVirtualItems()
  const beforeNaN = tracker.requestUpdateCount

  controller.setOptions({ count: 1 })
  expect(tracker.requestUpdateCount).toBe(beforeNaN)

  // Signed zero: -0 and +0 are treated as equal (matching core's `===`).
  keyVal = 0
  controller.setOptions({ count: 1 })
  expect(tracker.requestUpdateCount).toBe(beforeNaN + 1)
  controller.getVirtualizer().getVirtualItems()
  const beforeNegZero = tracker.requestUpdateCount

  keyVal = -0
  controller.setOptions({ count: 1 })
  expect(tracker.requestUpdateCount).toBe(beforeNegZero)

  controller.hostDisconnected()
})

test('setOptions skips edge-key probe on partial updates without a defined count', () => {
  const tracker = createHost()
  const scrollEl = document.createElement('div')
  const items = [{ id: 'a' }, { id: 'b' }]
  const getItemKey = (i: number) => items[i]!.id
  const controller = new VirtualizerController(tracker.host, {
    count: items.length,
    overscan: 2,
    anchorTo: 'end',
    getScrollElement: () => scrollEl,
    estimateSize: () => 50,
    getItemKey,
  })
  controller.hostConnected()
  controller.getVirtualizer().getVirtualItems()
  const beforePartial = tracker.requestUpdateCount

  items.pop()
  expect(() => controller.setOptions({})).not.toThrow()
  expect(() => controller.setOptions({ count: undefined })).not.toThrow()
  expect(() => controller.setOptions({ overscan: 2 })).not.toThrow()
  expect(() => controller.setOptions({ getItemKey })).not.toThrow()
  expect(() =>
    controller.setOptions({ count: undefined, getItemKey }),
  ).not.toThrow()

  // Inherited and non-enumerable `count` properties are ignored by applyOptions
  // and must not trigger the edge-key probe either.
  let inheritedGetterReads = 0
  class InheritedCountOptions {
    get count() {
      inheritedGetterReads++
      return items.length
    }
    getItemKey = getItemKey
  }
  expect(() => controller.setOptions(new InheritedCountOptions())).not.toThrow()
  expect(inheritedGetterReads).toBe(0)

  const nonEnumCount = { getItemKey }
  Object.defineProperty(nonEnumCount, 'count', {
    value: items.length,
    enumerable: false,
  })
  expect(() => controller.setOptions(nonEnumCount)).not.toThrow()
  expect(tracker.requestUpdateCount).toBe(beforePartial)

  controller.setOptions({ count: items.length })
  expect(controller.getVirtualizer().options.count).toBe(1)
  expect(tracker.requestUpdateCount).toBe(beforePartial + 1)

  // An own enumerable `count` getter is read once, matching applyOptions.
  let ownGetterReads = 0
  controller.setOptions({
    get count() {
      ownGetterReads++
      return items.length
    },
  })
  expect(ownGetterReads).toBe(1)

  controller.hostDisconnected()
})
