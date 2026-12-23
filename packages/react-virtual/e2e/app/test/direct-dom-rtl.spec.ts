import { expect, test } from '@playwright/test'

for (const mode of ['position', 'transform'] as const) {
  test(`directDomUpdates mode=${mode} fills a horizontal RTL list from the right`, async ({
    page,
  }) => {
    await page.goto(`/direct-dom-rtl/?mode=${mode}`)
    const scroller = page.locator('#scroll-container')

    // The rows whose boxes are fully inside the scroller, from right to left.
    const visibleRows = () =>
      scroller.evaluate((el) => {
        const view = el.getBoundingClientRect()
        return Array.from(el.querySelectorAll<HTMLElement>('[data-index]'))
          .map((row) => ({
            index: Number(row.dataset.index),
            box: row.getBoundingClientRect(),
          }))
          .filter(({ box }) => box.left >= view.left && box.right <= view.right)
          .sort((a, b) => b.box.right - a.box.right)
          .map(({ index }) => index)
      })

    await expect.poll(visibleRows).toEqual([0, 1, 2, 3, 4])

    await scroller.evaluate((el) => el.scrollTo({ left: -10000 }))
    await expect.poll(visibleRows).toEqual([100, 101, 102, 103, 104])

    await scroller.evaluate((el) => el.scrollTo({ left: -el.scrollWidth }))
    await expect.poll(visibleRows).toEqual([195, 196, 197, 198, 199])
  })
}
