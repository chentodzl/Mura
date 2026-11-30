import { describe, expect, it } from 'vitest'
import { scrollToAnchor, topBar } from './viewAnchor'

describe('topBar', () => {
  it('picks the earliest bar not hidden under the top bar', () => {
    const places = [
      { bar: 1, top: -200, bottom: -100 }, // scrolled past
      { bar: 2, top: 40, bottom: 70 }, // still under the top bar
      { bar: 4, top: 60, bottom: 160 },
      { bar: 3, top: 60, bottom: 160 }, // same line as bar 4
    ]
    expect(topBar(places)).toEqual({ bar: 3, y: 60 })
  })

  it('finds nothing when there are no bars', () => {
    expect(topBar([])).toBeNull()
  })
})

describe('scrollToAnchor', () => {
  it('scrolls so the bar sits where it was', () => {
    expect(scrollToAnchor({ bar: 5, y: 100 }, [{ bar: 5, top: 900, bottom: 1000 }])).toBe(800)
  })

  it('uses the nearest bar when this view has no place for it', () => {
    const places = [
      { bar: 2, top: 300, bottom: 400 },
      { bar: 9, top: 2000, bottom: 2100 },
    ]
    expect(scrollToAnchor({ bar: 4, y: 100 }, places)).toBe(200)
  })

  it('has nothing to scroll to when there are no bars', () => {
    expect(scrollToAnchor({ bar: 4, y: 100 }, [])).toBeNull()
  })
})
