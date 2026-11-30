import { describe, expect, it } from 'vitest'
import { pairNotes, scoreNotes } from './noteMatch'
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

  it('skips rests and grace notes, but counts them in the note numbers', () => {
    const notes = scoreNotes(doc, 0, 3)
    expect(notes.map((note) => [note.ref.index, note.onset])).toEqual([[2, 0.25]])
  })

  it('works out pitch as semitones', () => {
    expect(scoreNotes(doc, 0, 1).map((note) => note.pitch)).toEqual([72, 74, 76])
  })
})

describe('pairNotes', () => {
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
