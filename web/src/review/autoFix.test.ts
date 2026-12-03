import { describe, expect, it } from 'vitest'
import { barAddsUp, fixSixteenths, setFixUndone } from './autoFix'
import { startReview } from './reviewState'
import { parseScore, serializeScore } from './scoreEdit'

// homr's style, 2/4 with 8 steps a quarter: a 32nd is 1 step, a 16th 2, an eighth 4
const n = (type: string, duration: number, beams: string[] = [], extra = '') =>
  `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${extra}<staff>1</staff>${beams
    .map((value, i) => `<beam number="${i + 1}">${value}</beam>`)
    .join('')}</note>`
const group32 = () => n('32nd', 1, ['begin', 'begin', 'begin']) + n('32nd', 1, ['continue', 'continue', 'continue']) + n('32nd', 1, ['continue', 'continue', 'continue']) + n('32nd', 1, ['end', 'end', 'end'])
const eighths = () => n('eighth', 4, ['begin']) + n('eighth', 4, ['end'])

function score(...bars: string[]) {
  return serializeScore(
    parseScore(
      `<score-partwise><part-list/><part id="P1">${bars
        .map((body, i) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>8</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>' : ''}${body}</measure>`)
        .join('')}</part></score-partwise>`,
    ),
  )
}

const types = (doc: Document, bar: number) =>
  Array.from(doc.getElementsByTagName('measure')[bar - 1].getElementsByTagName('type')).map((t) => t.textContent)

describe('fixSixteenths', () => {
  it('changes 32nds to 16ths when that makes the bar add up, beams and all (bar 58 of the test sheet)', () => {
    // Two groups of four "32nds": 1 beat in a 2/4 bar
    const doc = parseScore(score(eighths() + eighths(), group32() + group32(), eighths() + eighths()))
    const fixes = fixSixteenths(doc)

    expect(fixes).toEqual([{ bar: 2, notes: [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({ part: 0, index, dotted: false })), undone: false }])
    expect(types(doc, 2)).toEqual(Array(8).fill('16th'))
    expect(barAddsUp(doc, 2)).toBe(true)
    // Two beams now, not three
    expect(doc.getElementsByTagName('measure')[1].querySelectorAll('beam[number="3"]')).toHaveLength(0)
  })

  it('fixes a bar with 32nds mixed with longer notes (bar 22)', () => {
    const doc = parseScore(score(eighths() + eighths(), n('32nd', 1, ['begin', 'forward hook']) + n('eighth', 4, ['continue']) + n('16th', 2, ['end', 'backward hook']) + n('16th', 2, ['begin', 'forward hook']) + n('eighth', 4, ['continue']) + n('16th', 2, ['end', 'backward hook']), eighths() + eighths()))
    expect(fixSixteenths(doc).map((fix) => fix.bar)).toEqual([2])
    expect(types(doc, 2)).toEqual(['16th', 'eighth', '16th', '16th', 'eighth', '16th'])
  })

  it('leaves a bar alone when the change wouldn’t make it add up exactly', () => {
    // A 32nd and three eighths: 1⅝ beats, and with a 16th still only 1¾
    const xml = score(eighths() + eighths(), n('32nd', 1, ['begin', 'forward hook']) + n('eighth', 4, ['end']) + eighths(), eighths() + eighths())
    const doc = parseScore(xml)
    expect(fixSixteenths(doc)).toEqual([])
    expect(serializeScore(doc)).toBe(xml)
  })

  it('leaves real 32nds alone: in a bar too long, or one that already adds up', () => {
    // 1 beat of 32nds, two eighths and a quarter: 3 beats, too long, and 16ths would only add more
    const doc = parseScore(score(eighths() + eighths(), group32() + group32() + eighths() + n('quarter', 8), eighths() + eighths()))
    expect(fixSixteenths(doc)).toEqual([])
    const fine = parseScore(score(eighths() + eighths(), group32() + group32() + group32() + group32(), eighths() + eighths()))
    expect(fixSixteenths(fine)).toEqual([]) // four groups of real 32nds fill 2/4
  })

  it('can be undone and made again', () => {
    const doc = parseScore(score(eighths() + eighths(), group32() + group32(), eighths() + eighths()))
    const [fix] = fixSixteenths(doc)
    setFixUndone(doc, fix, true)
    expect(types(doc, 2)).toEqual(Array(8).fill('32nd'))
    expect(barAddsUp(doc, 2)).toBe(false)
    setFixUndone(doc, fix, false)
    expect(types(doc, 2)).toEqual(Array(8).fill('16th'))
    expect(barAddsUp(doc, 2)).toBe(true)
  })
})

describe('startReview with Murora’s fixes', () => {
  it('starts from the fixed music, with each fix to look at and checked fully', () => {
    const state = startReview(score(eighths() + eighths(), group32() + group32(), eighths() + eighths()))
    expect(state.autoFixed?.map((fix) => fix.bar)).toEqual([2])
    expect(state.items).toEqual([{ kind: 'fixed', id: 'fixed-2', bars: [2] }]) // no "doesn't add up" item
    expect(state.checks.bars.has(2)).toBe(false)
    expect(types(parseScore(state.xml), 2)).toEqual(Array(8).fill('16th'))
  })

  it('leaves the music as it came when there is nothing to fix', () => {
    const xml = score(eighths() + eighths(), eighths() + eighths())
    expect(startReview(xml).xml).toBe(xml)
  })
})
