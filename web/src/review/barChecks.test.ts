import { describe, expect, it } from 'vitest'
import { levelOf, readBarChecks, shiftBars, upgradeChecks, writeBarChecks, type BarChecks } from './barChecks'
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
    writeBarChecks(doc, { piece: 'pitch-only', bars: new Map([[12, 'skip'], [3, 'everything']]) })
    const again = readBarChecks(parseScore(serializeScore(doc)))
    expect(again.piece).toBe('pitch-only')
    expect([...again.bars]).toEqual([[3, 'everything'], [12, 'skip']])
  })

  it('are saved where MusicXML expects them', () => {
    const doc = blank()
    writeBarChecks(doc, { piece: 'everything', bars: new Map([[2, 'pitch-only']]) })
    const xml = serializeScore(doc)
    expect(xml).toContain(
      '<identification><miscellaneous><miscellaneous-field name="murora-piece-check">everything</miscellaneous-field><miscellaneous-field name="murora-bar-checks">2:pitch-only</miscellaneous-field></miscellaneous></identification>',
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

  it('reads the retired "Pitch and tempo" as Pitch only, and drops levels it doesn’t know', () => {
    const doc = parseScore(
      '<score-partwise><identification><miscellaneous><miscellaneous-field name="murora-piece-check">pitch-and-tempo</miscellaneous-field><miscellaneous-field name="murora-bar-checks">2:pitch-and-tempo 4:skip 6:loud</miscellaneous-field></miscellaneous></identification><part-list/></score-partwise>',
    )
    expect(readBarChecks(doc)).toEqual({ piece: 'pitch-only', bars: new Map([[2, 'pitch-only'], [4, 'skip']]) })
  })

  it('brings checks saved mid-review up to date', () => {
    const saved = { piece: 'pitch-and-tempo', bars: new Map([[2, 'pitch-and-tempo'], [4, 'skip']]) } as unknown as BarChecks
    expect(upgradeChecks(saved)).toEqual({ piece: 'pitch-only', bars: new Map([[2, 'pitch-only'], [4, 'skip']]) })
  })

  it('moves bar settings along when bars are added before them', () => {
    const moved = shiftBars(new Map([[2, 'skip'], [9, 'pitch-only']]), 5, 6)
    expect([...moved]).toEqual([[2, 'skip'], [15, 'pitch-only']])
  })
})
