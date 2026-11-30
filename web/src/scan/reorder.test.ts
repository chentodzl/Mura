import { describe, expect, it } from 'vitest'
import { moveItem, nearestIndex } from './reorder'

describe('moveItem', () => {
  it('moves an item later or earlier', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('keeps the item inside the list at the ends', () => {
    expect(moveItem(['a', 'b'], 1, 5)).toEqual(['a', 'b'])
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
  })

  it('leaves the original list alone', () => {
    const list = ['a', 'b']
    moveItem(list, 0, 1)
    expect(list).toEqual(['a', 'b'])
  })
})

describe('nearestIndex', () => {
  // Two rows of two pages, 100 x 130 each, 20 apart
  const boxes = [
    { left: 0, top: 0, width: 100, height: 130 },
    { left: 120, top: 0, width: 100, height: 130 },
    { left: 0, top: 150, width: 100, height: 130 },
    { left: 120, top: 150, width: 100, height: 130 },
  ]

  it('finds the page under the pointer', () => {
    expect(nearestIndex(boxes, 50, 60)).toBe(0)
    expect(nearestIndex(boxes, 170, 200)).toBe(3)
  })

  it('picks the nearest page in the gaps and past the ends', () => {
    expect(nearestIndex(boxes, 108, 60)).toBe(0)
    expect(nearestIndex(boxes, 400, 200)).toBe(3)
    expect(nearestIndex(boxes, 50, 400)).toBe(2)
  })

  it('returns -1 with no pages', () => {
    expect(nearestIndex([], 0, 0)).toBe(-1)
  })
})
