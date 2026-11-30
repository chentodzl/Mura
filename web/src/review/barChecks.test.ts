import { describe, expect, it } from 'vitest'
import { levelOf, readBarChecks, shiftBars, writeBarChecks, type BarChecks } from './barChecks'
import { parseScore, serializeScore } from './scoreEdit'

const blank = () =>
  parseScore('<score-partwise><work><work-title>Scales</work-title></work><part-list/><part id="P1"/></score-partwise>')

describe('bar checks', () => {
  it('a bar follows the whole piece unless set on its own', () => {
    const checks: BarChecks = { piece: 'pitch-only', bars: new Map([[2, 'skip']]) }
    expect(levelOf(checks, 1)).toBe('pitch-only')
    expect(levelOf(checks, 2)).toBe('skip')
  })

  it('are saved in the sheet and read back', () => {
    const doc = blank()
    writeBarChecks(doc, { piece: 'pitch-and-tempo', bars: new Map([[12, 'skip'], [3, 'pitch-only']]) })
    const again = readBarChecks(parseScore(serializeScore(doc)))
    expect(again.piece).toBe('pitch-and-tempo')
    expect([...again.bars]).toEqual([[3, 'pitch-only'], [12, 'skip']])
  })

  it('are saved where MusicXML expects them', () => {
    const doc = blank()
    writeBarChecks(doc, { piece: 'everything', bars: new Map([[2, 'pitch-and-tempo']]) })
    const xml = serializeScore(doc)
    expect(xml).toContain(
      '<identification><miscellaneous><miscellaneous-field name="murora-piece-check">everything</miscellaneous-field><miscellaneous-field name="murora-bar-checks">2:pitch-and-tempo</miscellaneous-field></miscellaneous></identification>',
    )
    // After the title, before the part list
    expect(xml.indexOf('<work>')).toBeLessThan(xml.indexOf('<identification>'))
    expect(xml.indexOf('<identification>')).toBeLessThan(xml.indexOf('<part-list'))
  })

  it('writing twice replaces the old settings', () => {
    const doc = blank()
    writeBarChecks(doc, { piece: 'everything', bars: new Map([[2, 'skip']]) })
    writeBarChecks(doc, { piece: 'everything', bars: new Map([[5, 'pitch-only']]) })
    expect(doc.getElementsByTagName('miscellaneous-field')).toHaveLength(2)
    expect([...readBarChecks(doc).bars]).toEqual([[5, 'pitch-only']])
  })

  it('leaves out bars already at the piece’s level', () => {
    const doc = blank()
    writeBarChecks(doc, { piece: 'pitch-only', bars: new Map([[2, 'pitch-only'], [3, 'skip']]) })
    expect([...readBarChecks(doc).bars]).toEqual([[3, 'skip']])
  })

  it('reads a sheet with no settings as "check everything"', () => {
    expect(readBarChecks(blank())).toEqual({ piece: 'everything', bars: new Map() })
  })

  it('moves bar settings along when bars are added before them', () => {
    const moved = shiftBars(new Map([[2, 'skip'], [9, 'pitch-only']]), 5, 6)
    expect([...moved]).toEqual([[2, 'skip'], [15, 'pitch-only']])
  })
})
