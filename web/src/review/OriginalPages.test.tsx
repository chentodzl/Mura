import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OriginalPages } from './OriginalPages'
import type { PageBox } from './pageBoxes'
import type { Anchor, TopBarReader } from './viewAnchor'

const boxes: PageBox[] = [
  { bar: 2, page: 0, left: 100, top: 200, right: 300, bottom: 220 },
  { bar: 40, page: 1, left: 100, top: 900, right: 300, bottom: 920 },
]

function setup(selectedBars: number[], landOn: Anchor | null = null) {
  const onBarTap = vi.fn()
  const topBarRef: TopBarReader = { current: null }
  const view = render(
    <OriginalPages
      pages={[{ url: 'blob:1' }, { url: 'blob:2' }]}
      boxes={boxes}
      marks={new Map([[2, 'unsure'], [40, 'unsure']])}
      selectedBars={selectedBars}
      onBarTap={onBarTap}
      landOn={landOn}
      topBarRef={topBarRef}
    />,
  )
  return { ...view, onBarTap, topBarRef }
}

// The test page has no layout: give the images a size, and the bar boxes a place on screen
function load(index: number) {
  const image = screen.getByRole('img', { name: `Page ${index + 1} of your music` })
  Object.defineProperty(image, 'naturalWidth', { value: 1000 })
  Object.defineProperty(image, 'naturalHeight', { value: 1300 })
  fireEvent.load(image)
}

// Page 1 at 0–1300 px down the window, page 2 at 1300–2600 px
function placePages(scrolled: number) {
  HTMLElement.prototype.getBoundingClientRect = function () {
    const top = (this.getAttribute('alt') === 'Page 2 of your music' ? 1300 : 0) - scrolled
    return { top, bottom: top + 1300, left: 0, right: 1000, width: 1000, height: 1300 } as DOMRect
  }
}

function placeBoxes(top: number) {
  HTMLElement.prototype.getBoundingClientRect = function () {
    return { top, bottom: top + 60, left: 0, right: 100, width: 100, height: 60 } as DOMRect
  }
}

const realRect = HTMLElement.prototype.getBoundingClientRect

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect
  vi.restoreAllMocks()
})

describe('OriginalPages', () => {
  it('shows every page with its label', () => {
    setup([2])
    expect(screen.getAllByRole('img')).toHaveLength(2)
    expect(screen.getByText('Page 2')).toBeInTheDocument()
  })

  it('marks unsure bars on their page once the page has loaded', () => {
    const { onBarTap } = setup([2])
    expect(screen.queryByRole('button', { name: 'Bar 40' })).not.toBeInTheDocument()
    load(1)
    fireEvent.click(screen.getByRole('button', { name: 'Bar 40' }))
    expect(onBarTap).toHaveBeenCalledWith(40)
  })

  it('opens at the bar that was at the top of the scanned music, not the selected bar', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    placePages(0)
    setup([2], { bar: 40, y: 100 })
    load(0)
    expect(scrollBy).not.toHaveBeenCalled() // waits for every page's size
    load(1)

    // Bar 40's box starts 875 px down page 2 (its notes, grown to cover the staff)
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 1300 + 875 - 100)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('stays put when switched to with no bar to land on', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    placePages(0)
    setup([40])
    load(0)
    load(1)
    expect(scrollBy).not.toHaveBeenCalled()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('tells the review screen which bar is at the top of the screen', () => {
    placePages(1500) // scrolled down into page 2, past bar 2
    const { topBarRef } = setup([2])
    load(0)
    load(1)
    expect(topBarRef.current?.()).toEqual({ bar: 40, y: expect.closeTo(1300 + 875 - 1500) })
  })

  it('glides to a bar picked later, and leaves the page alone when it is already in view', () => {
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    placeBoxes(200) // in view
    const { rerender } = setup([2])
    load(0)
    load(1)
    expect(scrollTo).not.toHaveBeenCalled()

    placeBoxes(2000)
    rerender(
      <OriginalPages
        pages={[{ url: 'blob:1' }, { url: 'blob:2' }]}
        boxes={boxes}
        marks={new Map([[2, 'unsure'], [40, 'unsure']])}
        selectedBars={[40]}
        onBarTap={vi.fn()}
      />,
    )
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }))
  })
})
