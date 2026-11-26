import { beforeEach, describe, expect, it } from 'vitest'
import { labelPages } from './pageLabels'

// A container like the one OSMD fills: one box per page of the original sheet
function sheetWithPages(count: number): HTMLElement {
  const container = document.createElement('div')
  for (let n = 1; n <= count; n++) {
    const page = document.createElement('div')
    page.id = `osmdCanvasPage${n}`
    container.append(page)
  }
  return container
}

const labels = (container: HTMLElement) =>
  [...container.querySelectorAll('.sheet-page-label')].map((label) => label.textContent)

describe('labelPages', () => {
  let container: HTMLElement

  beforeEach(() => {
    container = sheetWithPages(3)
  })

  it('puts a numbered label above each page', () => {
    labelPages(container)

    expect(labels(container)).toEqual(['Page 1', 'Page 2', 'Page 3'])
    const order = [...container.children].map((el) => el.id || el.textContent)
    expect(order).toEqual([
      'Page 1', 'osmdCanvasPage1',
      'Page 2', 'osmdCanvasPage2',
      'Page 3', 'osmdCanvasPage3',
    ])
  })

  it('leaves the pages themselves untouched, so nothing on the drawing moves', () => {
    labelPages(container)

    for (const page of container.querySelectorAll('[id^="osmdCanvasPage"]')) {
      expect(page.children).toHaveLength(0)
    }
  })

  it('shows no label on a one-page sheet', () => {
    const single = sheetWithPages(1)
    labelPages(single)

    expect(labels(single)).toEqual([])
  })

  it('does not double up when the sheet is redrawn', () => {
    labelPages(container)
    labelPages(container)

    expect(labels(container)).toEqual(['Page 1', 'Page 2', 'Page 3'])
  })

  it('follows the pages after a redraw changes how many there are', () => {
    labelPages(container)
    // A redraw replaces OSMD's page boxes, here with just two
    container.querySelectorAll('[id^="osmdCanvasPage"]').forEach((page) => page.remove())
    container.append(...sheetWithPages(2).children)
    labelPages(container)

    expect(labels(container)).toEqual(['Page 1', 'Page 2'])
    expect(container.firstElementChild?.textContent).toBe('Page 1')
  })
})
