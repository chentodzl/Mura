// The page sizes Murora sends to the scanner. (Drawing the pages needs a real
// browser canvas, so that part is checked in the browser, not here.)
import { describe, expect, it } from 'vitest'
import { MAX_SIDE, fitWithin, isPdf, pdfScale } from './pages'

describe('pdfScale', () => {
  it('draws a normal page at print quality (300 DPI)', () => {
    // Letter: 612 x 792 points -> 2550 x 3300 pixels, under the cap
    expect(pdfScale(612, 792)).toBeCloseTo(300 / 72)
  })

  it('caps huge scanned pages so the long side is MAX_SIDE', () => {
    // Pages of the friends' scanned PDF were 2464 x 3163 points
    expect(Math.round(3163 * pdfScale(2464, 3163))).toBe(MAX_SIDE)
  })
})

describe('fitWithin', () => {
  it('shrinks a big phone photo, keeping its shape', () => {
    expect(fitWithin(4272, 5712)).toEqual({ width: 2618, height: MAX_SIDE })
  })

  it('never enlarges a small photo', () => {
    expect(fitWithin(1536, 2048)).toEqual({ width: 1536, height: 2048 })
  })

  it('works for landscape photos', () => {
    expect(fitWithin(7000, 3500)).toEqual({ width: MAX_SIDE, height: 1750 })
  })
})

describe('isPdf', () => {
  it('knows a PDF by name or type', () => {
    expect(isPdf(new File([''], 'Aurora.PDF'))).toBe(true)
    expect(isPdf(new File([''], 'download', { type: 'application/pdf' }))).toBe(true)
    expect(isPdf(new File([''], 'photo.jpg', { type: 'image/jpeg' }))).toBe(false)
  })
})
