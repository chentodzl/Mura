import { describe, expect, it } from 'vitest'
import { addNoteAfter, canRemoveNote, canSwapRest, parseScore, removeNote, swapRest, voiceBeats, type NoteRef } from './scoreEdit'

// 2/4, 8 steps a quarter
const n = (step: string, duration: number, type: string, beams: string[] = [], extra = '') =>
  `<note>${extra.includes('<chord/>') ? '<chord/>' : ''}<pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration>${extra.includes('<tie') ? '<tie type="start"/>' : ''}<voice>1</voice><type>${type}</type><staff>1</staff>${beams
    .map((value, i) => `<beam number="${i + 1}">${value}</beam>`)
    .join('')}${extra.includes('<tie') ? '<notations><tied type="start"/><articulations><staccato/></articulations></notations>' : ''}</note>`
const rest = (duration: number, type: string, measure = false) =>
  `<note><rest${measure ? ' measure="yes"' : ''}/><duration>${duration}</duration><voice>1</voice>${type ? `<type>${type}</type>` : ''}<staff>1</staff></note>`

function bar(body: string) {
  return parseScore(
    `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>8</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>${body}</measure></part></score-partwise>`,
  )
}

const ref = (index: number): NoteRef => ({ part: 0, bar: 1, index })
const notes = (doc: Document) => Array.from(doc.getElementsByTagName('note'))
const steps = (doc: Document) => notes(doc).map((note) => note.getElementsByTagName('step')[0]?.textContent ?? 'rest')
const beams = (note: Element) =>
  Array.from(note.getElementsByTagName('beam')).map((beam) => `${beam.getAttribute('number')}:${beam.textContent}`)

// Bar 78 of the test sheet: three 8ths in 2/4, an 8th short
const bar78 = () => bar(n('C', 4, 'eighth', ['begin']) + n('E', 4, 'eighth', ['end']) + n('G', 4, 'eighth'))

describe('addNoteAfter', () => {
  it('puts a copy right after the note and returns it, so the bar can add up', () => {
    const doc = bar78()
    const added = addNoteAfter(doc, ref(2))
    expect(added).toEqual(ref(3))
    expect(steps(doc)).toEqual(['C', 'E', 'G', 'G'])
    expect(voiceBeats(doc, ref(0))).toEqual({ beats: 2, expected: 2 })
  })

  it('joins the copy to the note’s beam group', () => {
    const doc = bar78()
    addNoteAfter(doc, ref(0))
    expect(steps(doc)).toEqual(['C', 'C', 'E', 'G'])
    expect(notes(doc).map(beams)).toEqual([['1:begin'], ['1:continue'], ['1:end'], []])
  })

  it('gives the copy no tie of its own, but keeps marks like staccato', () => {
    const doc = bar(n('C', 8, 'quarter', [], '<tie') + n('C', 8, 'quarter'))
    addNoteAfter(doc, ref(0))
    const copy = notes(doc)[1]
    expect(copy.getElementsByTagName('tie')).toHaveLength(0)
    expect(copy.getElementsByTagName('tied')).toHaveLength(0)
    expect(copy.getElementsByTagName('staccato')).toHaveLength(1)
  })

  it('copies a whole chord after the chord, as one note', () => {
    const doc = bar(n('C', 8, 'quarter') + n('E', 8, 'quarter', [], '<chord/>') + n('G', 8, 'quarter'))
    expect(addNoteAfter(doc, ref(1))).toEqual(ref(2)) // tapped the chord's top note
    expect(steps(doc)).toEqual(['C', 'E', 'C', 'G'])
    expect(notes(doc)[2].getElementsByTagName('chord')).toHaveLength(0)
  })

  it('keeps the next voice starting at the beginning of the bar', () => {
    const voice2 = n('E', 16, 'half').replace('<voice>1</voice>', '<voice>2</voice>')
    const doc = bar(n('C', 8, 'quarter') + '<backup><duration>8</duration></backup>' + voice2)
    addNoteAfter(doc, ref(0))
    expect(doc.getElementsByTagName('backup')[0].getElementsByTagName('duration')[0].textContent).toBe('16')
  })

  it('makes a copy of a whole-bar rest a plain whole rest, to be shortened', () => {
    const doc = bar(rest(16, '', true))
    addNoteAfter(doc, ref(0))
    const copy = notes(doc)[1]
    expect(copy.getElementsByTagName('rest')[0].hasAttribute('measure')).toBe(false)
    expect(copy.getElementsByTagName('type')[0].textContent).toBe('whole')
  })
})

describe('removeNote', () => {
  it('takes a note out and returns the one before it', () => {
    const doc = bar(n('C', 4, 'eighth', ['begin']) + n('E', 4, 'eighth', ['continue']) + n('G', 4, 'eighth', ['end']) + n('A', 4, 'eighth') + n('B', 4, 'eighth'))
    expect(removeNote(doc, ref(4))).toEqual(ref(3))
    expect(steps(doc)).toEqual(['C', 'E', 'G', 'A'])
  })

  it('closes up the beam group around it', () => {
    const doc = bar(n('C', 4, 'eighth', ['begin']) + n('E', 4, 'eighth', ['continue']) + n('G', 4, 'eighth', ['end']))
    removeNote(doc, ref(2))
    expect(notes(doc).map(beams)).toEqual([['1:begin'], ['1:end']])
    removeNote(doc, ref(1))
    expect(notes(doc).map(beams)).toEqual([[]]) // one 8th on its own gets a flag
  })

  it('returns the first note when the first one is removed', () => {
    const doc = bar78()
    expect(removeNote(doc, ref(0))).toEqual(ref(0))
    expect(steps(doc)).toEqual(['E', 'G'])
  })

  it('removes one note of a chord, leaving the rest of the chord', () => {
    const doc = bar(n('C', 8, 'quarter', ['begin']) + n('E', 8, 'quarter', [], '<chord/>') + n('G', 8, 'quarter'))
    expect(removeNote(doc, ref(0))).toEqual(ref(0)) // the chord's first note
    expect(steps(doc)).toEqual(['E', 'G'])
    expect(notes(doc)[0].getElementsByTagName('chord')).toHaveLength(0)
    expect(beams(notes(doc)[0])).toEqual(['1:begin']) // took over the first note's beam
  })

  it('keeps the last note or rest in a bar', () => {
    const doc = bar(n('C', 16, 'half'))
    expect(canRemoveNote(doc, ref(0))).toBe(false)
    expect(removeNote(doc, ref(0))).toBeNull()
    expect(steps(doc)).toEqual(['C'])
  })

  it('keeps the next voice starting at the beginning of the bar', () => {
    const voice2 = n('E', 16, 'half').replace('<voice>1</voice>', '<voice>2</voice>')
    const doc = bar(n('C', 8, 'quarter') + n('D', 8, 'quarter') + '<backup><duration>16</duration></backup>' + voice2)
    removeNote(doc, ref(1))
    expect(doc.getElementsByTagName('backup')[0].getElementsByTagName('duration')[0].textContent).toBe('8')
  })
})

describe('swapRest', () => {
  it('turns a note into a rest of the same length, out of its beam group', () => {
    const doc = bar(n('C', 4, 'eighth', ['begin']) + n('E', 4, 'eighth', ['continue']) + n('G', 4, 'eighth', ['end']) + n('A', 4, 'eighth'))
    swapRest(doc, ref(2))
    expect(steps(doc)).toEqual(['C', 'E', 'rest', 'A'])
    expect(notes(doc)[2].getElementsByTagName('duration')[0].textContent).toBe('4')
    expect(notes(doc).map(beams)).toEqual([['1:begin'], ['1:end'], [], []])
  })

  // Where a rest is pinned on the staff (empty when the drawing places it itself)
  const restSpot = (doc: Document, index: number) => {
    const rest = notes(doc)[index].getElementsByTagName('rest')[0]
    return ['display-step', 'display-octave'].map((tag) => rest.getElementsByTagName(tag)[0]?.textContent).join('')
  }

  it('pins a rest left under a beam to the middle line, not level with the notes beside it', () => {
    const doc = bar(n('C', 4, 'eighth', ['begin']) + n('E', 4, 'eighth', ['continue']) + n('G', 4, 'eighth', ['end']) + n('A', 4, 'eighth'))
    swapRest(doc, ref(1))
    expect(notes(doc).map(beams)).toEqual([['1:begin'], [], ['1:end'], []])
    expect(restSpot(doc, 1)).toBe('B4')
  })

  it('finds the middle line from the clef in force, from an earlier bar too', () => {
    const doc = parseScore(
      `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>8</divisions><clef><sign>F</sign><line>4</line></clef></attributes>${n('C', 16, 'half')}</measure>` +
        `<measure number="2">${n('C', 4, 'eighth', ['begin']) + n('E', 4, 'eighth', ['continue']) + n('G', 4, 'eighth', ['end'])}</measure></part></score-partwise>`,
    )
    swapRest(doc, { part: 0, bar: 2, index: 1 })
    expect(restSpot(doc, 2)).toBe('D3')
  })

  it('leaves a rest outside the beam to sit where rests usually do', () => {
    const doc = bar(n('C', 4, 'eighth', ['begin']) + n('E', 4, 'eighth', ['continue']) + n('G', 4, 'eighth', ['end']) + n('A', 4, 'eighth'))
    swapRest(doc, ref(2))
    expect(restSpot(doc, 2)).toBe('')
  })

  it('turns a rest into a note at the pitch of the note before it', () => {
    const doc = bar(n('F', 8, 'quarter') + rest(8, 'quarter'))
    swapRest(doc, ref(1))
    expect(steps(doc)).toEqual(['F', 'F'])
    expect(notes(doc)[1].getElementsByTagName('type')[0].textContent).toBe('quarter')
  })

  it('turns a whole-bar rest into a whole note on the middle line', () => {
    const doc = bar(rest(16, '', true))
    swapRest(doc, ref(0))
    expect(notes(doc)[0].getElementsByTagName('step')[0].textContent).toBe('B')
    expect(notes(doc)[0].getElementsByTagName('octave')[0].textContent).toBe('4')
    expect(notes(doc)[0].getElementsByTagName('type')[0].textContent).toBe('whole')
  })

  it('leaves chords alone', () => {
    const doc = bar(n('C', 8, 'quarter') + n('E', 8, 'quarter', [], '<chord/>') + n('G', 8, 'quarter'))
    expect(canSwapRest(doc, ref(0))).toBe(false)
    expect(canSwapRest(doc, ref(1))).toBe(false)
    expect(canSwapRest(doc, ref(2))).toBe(true)
  })
})
