import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OriginalPages } from './OriginalPages'
import type { PageBox } from './pageBoxes'

const boxes: PageBox[] = [
  { bar: 2, page: 0, left: 100, top: 200, right: 300, bottom: 220 },
  { bar: 40, page: 1, left: 100, top: 900, right: 300, bottom: 920 },
]

function setup(selectedBars: number[]) {
  const onBarTap = vi.fn()
  const view = render(
    <OriginalPages
      pages={[{ url: 'blob:1' }, { url: 'blob:2' }]}
      boxes={boxes}
      marks={new Map([[2, 'unsure'], [40, 'unsure']])}
      selectedBars={selectedBars}
      onBarTap={onBarTap}
    />,
  )
  return { ...view, onBarTap }
}

// The test page has no layout: give the images a size, and the bar boxes a place on screen
function load(index: number) {
  const image = screen.getByRole('img', { name: `Page ${index + 1} of your music` })
  Object.defineProperty(image, 'naturalWidth', { value: 1000 })
  Object.defineProperty(image, 'naturalHeight', { value: 1300 })
  fireEvent.load(image)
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

  it('jumps straight to the selected bar when the view opens, if it is off screen', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    placeBoxes(2000) // far below
    setup([40])
    load(1)
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }))
  })

  it('glides to a bar picked later, and leaves the page alone when it is already in view', () => {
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
