import { describe, expect, it } from 'vitest'
import { barAddsUp, fixSixteenths, fixText, setFixUndone } from './autoFix'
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

    expect(fixes).toEqual([
      {
        bar: 2,
        notes: [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({ part: 0, index, dotted: false, from: '32nd', to: '16th' })),
        undone: false,
      },
    ])
    expect(fixText(fixes[0])).toBe('Murora changed these 32nds to 16ths so the bar adds up.')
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

describe('fixSixteenths: beamed groups lasting half a beat (rule 2)', () => {
  const pair16 = () => n('16th', 2, ['begin', 'begin']) + n('16th', 2, ['end', 'end'])

  it('turns a pair of 16ths that should be 8ths back into 8ths (bar 66 of the test sheet)', () => {
    // A "16th pair" (½ beat) then 16th, 8th, 16th (1 beat): 1½ beats in 2/4
    const bar66 = pair16() + n('16th', 2, ['begin', 'forward hook']) + n('eighth', 4, ['continue']) + n('16th', 2, ['end', 'backward hook'])
    const doc = parseScore(score(eighths() + eighths(), bar66, eighths() + eighths()))
    const [fix] = fixSixteenths(doc)

    expect(fix.bar).toBe(2)
    expect(types(doc, 2)).toEqual(['eighth', 'eighth', '16th', 'eighth', '16th']) // the one-beat group is left alone
    expect(barAddsUp(doc, 2)).toBe(true)
    expect(fixText(fix)).toBe('Murora changed these 16ths to 8ths so the bar adds up.')

    setFixUndone(doc, fix, true)
    expect(types(doc, 2)).toEqual(['16th', '16th', '16th', 'eighth', '16th'])
  })

  it('takes a beam off a mixed half-beat group (bar 63: 16th and two 32nds)', () => {
    const group = n('16th', 2, ['begin', 'begin']) + n('32nd', 1, ['continue', 'continue', 'begin']) + n('32nd', 1, ['end', 'end', 'end'])
    const doc = parseScore(score(eighths() + eighths(), eighths() + group, eighths() + eighths()))
    const [fix] = fixSixteenths(doc)
    expect(types(doc, 2)).toEqual(['eighth', 'eighth', 'eighth', '16th', '16th'])
    expect(fixText(fix)).toBe('Murora took a beam off these notes so the bar adds up.')
  })

  it('only keeps a fix that makes the bar add up', () => {
    // Half-beat group of 16ths, but the bar is short by more than it would gain
    const doc = parseScore(score(eighths() + eighths(), pair16() + n('eighth', 4), eighths() + eighths()))
    expect(fixSixteenths(doc)).toEqual([])
  })

  it('leaves time signatures counted in 8ths alone (6/8)', () => {
    const xml = serializeScore(
      parseScore(
        `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>8</divisions><time><beats>6</beats><beat-type>8</beat-type></time></attributes>${n('eighth', 4).repeat(6)}</measure><measure number="2">${pair16()}${n('eighth', 4).repeat(4)}</measure><measure number="3">${n('eighth', 4).repeat(6)}</measure></part></score-partwise>`,
      ),
    )
    expect(fixSixteenths(parseScore(xml))).toEqual([])
  })

  it('says it changed one note', () => {
    expect(fixText({ bar: 1, notes: [{ part: 0, index: 0, dotted: false, from: '16th', to: 'eighth' }], undone: false })).toBe(
      'Murora changed this 16th to an 8th so the bar adds up.',
    )
  })

  it('undoes fixes saved before rule 2, which were all 32nds to 16ths', () => {
    const doc = parseScore(score(eighths() + eighths(), group32() + group32(), eighths() + eighths()))
    const [fix] = fixSixteenths(doc)
    const saved = { ...fix, notes: fix.notes.map(({ part, index, dotted }) => ({ part, index, dotted })) }
    setFixUndone(doc, saved, true)
    expect(types(doc, 2)).toEqual(Array(8).fill('32nd'))
    expect(fixText(saved)).toBe('Murora changed these 32nds to 16ths so the bar adds up.')
  })
})

describe('startReview with Murora’s fixes', () => {
  it('starts from the fixed music, with each fix to look at and checked fully', () => {
    const state = startReview(score(eighths() + eighths(), group32() + group32(), eighths() + eighths()))
    expect(state.autoFixed?.map((fix) => fix.bar)).toEqual([2])
    expect(state.items).toEqual([{ kind: 'fixed', id: 'fixed-2', bars: [2] }]) // no "doesn't add up" item
    expect(state.checks.bars.has(2)).toBe(false)
    expect(types(parseScore(state.xml), 2)).toEqual(Array(8).fill('16th'))
    // Kept as the starting copy for "Reset bar", Murora's fix included
    expect(state.start).toEqual({ xml: state.xml, autoFixed: state.autoFixed })
  })

  it('leaves the music as it came when there is nothing to fix', () => {
    const xml = score(eighths() + eighths(), eighths() + eighths())
    expect(startReview(xml).xml).toBe(xml)
  })
})
