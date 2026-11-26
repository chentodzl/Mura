import { describe, expect, it } from 'vitest'
import { beatsPerBar, DEFAULT_BEATS_PER_BAR } from './beatsPerBar'

function sheetIn(numerator: number) {
  return { Sheet: { SourceMeasures: [{ ActiveTimeSignature: { Numerator: numerator } }] } }
}

describe('beatsPerBar', () => {
  it('reads the top number of the first time signature', () => {
    expect(beatsPerBar(sheetIn(4))).toBe(4)
    expect(beatsPerBar(sheetIn(3))).toBe(3)
    expect(beatsPerBar(sheetIn(6))).toBe(6)
  })

  it('uses 4 when the sheet has no time signature', () => {
    expect(beatsPerBar({})).toBe(DEFAULT_BEATS_PER_BAR)
    expect(beatsPerBar({ Sheet: { SourceMeasures: [] } })).toBe(DEFAULT_BEATS_PER_BAR)
    expect(beatsPerBar({ Sheet: { SourceMeasures: [{ ActiveTimeSignature: null }] } })).toBe(4)
  })

  it('uses 4 for a time signature that makes no sense', () => {
    expect(beatsPerBar(sheetIn(0))).toBe(4)
    expect(beatsPerBar(sheetIn(2.5))).toBe(4)
    expect(beatsPerBar(sheetIn(Number.NaN))).toBe(4)
  })
})
