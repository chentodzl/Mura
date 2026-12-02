import { describe, expect, it } from 'vitest'
import { REST_PITCH, pairNotes, scoreNotes } from './noteMatch'
import { parseScore } from './scoreEdit'

const n = (step: string, octave: number, duration: number, extra = '') =>
  `<note>${extra}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration></note>`

// divisions 2: a quarter note is 2 ticks, an eighth is 1
const doc = parseScore(`<score-partwise><part-list/><part id="P1">
  <measure number="1"><attributes><divisions>2</divisions></attributes>${n('C', 5, 2)}${n('D', 5, 1)}${n('E', 5, 1)}</measure>
  <measure number="2">${n('C', 4, 4)}${n('E', 4, 4, '<chord/>')}${n('G', 4, 4, '<chord/>')}
    <backup><duration>4</duration></backup>${n('B', 3, 4).replace('</duration>', '</duration><staff>2</staff>')}</measure>
  <measure number="3"><note><rest/><duration>2</duration></note>${n('F', 5, 1, '<grace/>')}${n('G', 5, 2)}</measure>
</part></score-partwise>`)

describe('scoreNotes', () => {
  it('gives each note its start time in whole notes, using an earlier bar’s divisions', () => {
    expect(scoreNotes(doc, 0, 1).map((note) => [note.ref.index, note.onset])).toEqual([
      [0, 0],
      [1, 0.25],
      [2, 0.375],
    ])
  })

  it('gives chord notes the same start, and backup rewinds the time', () => {
    const notes = scoreNotes(doc, 0, 2)
    expect(notes.map((note) => [note.ref.index, note.onset, note.staff])).toEqual([
      [0, 0, '1'],
      [1, 0, '1'],
      [2, 0, '1'],
      [3, 0, '2'],
    ])
  })

  it('includes rests, lower than any note, and skips grace notes (still counted in the numbers)', () => {
    const notes = scoreNotes(doc, 0, 3)
    expect(notes.map((note) => [note.ref.index, note.onset, note.pitch])).toEqual([
      [0, 0, REST_PITCH],
      [2, 0.25, 79],
    ])
  })

  it('leaves out the rests of a multi-bar rest, which is checked as one', () => {
    const rest = '<note><rest measure="yes"/><duration>4</duration></note>'
    const rests = parseScore(`<score-partwise><part-list/><part id="P1">
      <measure number="1"><attributes><divisions>1</divisions><measure-style><multiple-rest>2</multiple-rest></measure-style></attributes>${rest}</measure>
      <measure number="2">${rest}</measure>
      <measure number="3">${rest}</measure>
    </part></score-partwise>`)
    expect(scoreNotes(rests, 0, 1)).toEqual([])
    expect(scoreNotes(rests, 0, 2)).toEqual([])
    expect(scoreNotes(rests, 0, 3)).toHaveLength(1) // a plain bar of rest after it
  })

  it('works out pitch as semitones', () => {
    expect(scoreNotes(doc, 0, 1).map((note) => note.pitch)).toEqual([72, 74, 76])
  })
})

describe('pairNotes', () => {
  it('pairs a rest and a note that start together on one staff (two voices)', () => {
    const score = [
      { ref: { part: 0, bar: 1, index: 0 }, staff: '1', onset: 0, pitch: 72 },
      { ref: { part: 0, bar: 1, index: 1 }, staff: '1', onset: 0, pitch: REST_PITCH },
    ]
    const drawn = [
      { item: 'note', staff: '1', onset: 0, pitch: 60 },
      { item: 'rest', staff: '1', onset: 0, pitch: REST_PITCH },
    ]
    const pairs = pairNotes(score, drawn)
    expect(pairs.get('note')?.index).toBe(0)
    expect(pairs.get('rest')?.index).toBe(1)
  })

  it('pairs chord notes low to high, whatever octave numbering the drawing uses', () => {
    const drawn = [
      { item: 'top', staff: '1', onset: 0, pitch: 31 },
      { item: 'bottom', staff: '1', onset: 0, pitch: 24 },
      { item: 'middle', staff: '1', onset: 0, pitch: 28 },
      { item: 'bass', staff: '2', onset: 0, pitch: 23 },
    ]
    const pairs = pairNotes(scoreNotes(doc, 0, 2), drawn)
    expect(pairs.get('bottom')?.index).toBe(0)
    expect(pairs.get('middle')?.index).toBe(1)
    expect(pairs.get('top')?.index).toBe(2)
    expect(pairs.get('bass')?.index).toBe(3)
  })

  it('leaves out notes it can’t match safely', () => {
    const drawn = [
      { item: 'extra', staff: '1', onset: 0.5, pitch: 70 },
      { item: 'first', staff: '1', onset: 0, pitch: 60 },
    ]
    const pairs = pairNotes(scoreNotes(doc, 0, 1), drawn)
    expect(pairs.get('first')?.index).toBe(0)
    expect(pairs.has('extra')).toBe(false)
  })
})
