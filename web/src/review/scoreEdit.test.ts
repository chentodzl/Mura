import { describe, expect, it } from 'vitest'
import {
  changeClef,
  clefBottomLine,
  findNote,
  keyAlter,
  measures,
  moveNote,
  noteName,
  parseScore,
  parts,
  serializeScore,
  setAccidental,
  setRestCount,
} from './scoreEdit'

const pitch = (step: string, octave: number, alter?: number) =>
  `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`
const note = (p: string, extra = '') =>
  `<note>${p}<duration>1</duration><type>quarter</type>${extra}<!-- imgpos: 10, 20 --></note>`

function score(bars: string[], { fifths = 0, clef = '<clef><sign>G</sign><line>2</line></clef>' } = {}) {
  const body = bars
    .map((b, i) => {
      const attributes = i === 0
        ? `<attributes><divisions>1</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${clef}</attributes>`
        : ''
      return `<measure number="${i + 1}">${attributes}${b}</measure>`
    })
    .join('')
  return parseScore(`<score-partwise><part-list/><part id="P1">${body}</part></score-partwise>`)
}

const names = (doc: ReturnType<typeof parseScore>, bar: number) =>
  Array.from(measures(parts(doc)[0])[bar - 1].getElementsByTagName('note')).map((_, index) =>
    noteName(doc, { part: 0, bar, index }),
  )

describe('helpers', () => {
  it('knows which notes a key signature sharpens or flattens', () => {
    expect(keyAlter('F', 1)).toBe(1) // G major
    expect(keyAlter('C', 1)).toBe(0)
    expect(keyAlter('B', -2)).toBe(-1) // B♭ major
    expect(keyAlter('E', -2)).toBe(-1)
    expect(keyAlter('A', -2)).toBe(0)
  })

  it('knows the note on each clef’s bottom line', () => {
    // Treble: E4. Bass: G2. Twelve lines and spaces apart.
    expect(clefBottomLine('G', 2) - clefBottomLine('F', 4)).toBe(12)
  })
})

describe('changeClef', () => {
  it('puts the treble clef back and renames the notes by their place on the staff', () => {
    // homr read a treble line in bass clef: the note on the bottom line came out as G2
    const doc = score([note(pitch('G', 2)) + note(pitch('B', 2)), note(pitch('E', 3))], {
      clef: '<clef><sign>F</sign><line>4</line></clef>',
    })
    changeClef(doc, {
      part: 0, staff: '1', bars: [1, 2],
      found: { sign: 'F', line: 4 }, usual: { sign: 'G', line: 2 },
    })
    expect(names(doc, 1)).toEqual(['E4', 'G4'])
    expect(names(doc, 2)).toEqual(['C5'])
    const clef = doc.getElementsByTagName('clef')[0]
    expect(clef.getElementsByTagName('sign')[0].textContent).toBe('G')
    expect(clef.getElementsByTagName('line')[0].textContent).toBe('2')
  })

  it('gives moved notes the key signature’s sharps', () => {
    // In G major, a note that lands on F becomes F♯
    const doc = score([note(pitch('A', 2))], { fifths: 1, clef: '<clef><sign>F</sign><line>4</line></clef>' })
    changeClef(doc, { part: 0, staff: '1', bars: [1], found: { sign: 'F', line: 4 }, usual: { sign: 'G', line: 2 } })
    expect(names(doc, 1)).toEqual(['F♯4'])
  })

  it('keeps a printed accidental', () => {
    const doc = score([note(pitch('A', 2, -1), '<accidental>flat</accidental>')], {
      clef: '<clef><sign>F</sign><line>4</line></clef>',
    })
    changeClef(doc, { part: 0, staff: '1', bars: [1], found: { sign: 'F', line: 4 }, usual: { sign: 'G', line: 2 } })
    expect(names(doc, 1)).toEqual(['F♭4'])
  })

  it('drops the now-unneeded switch back to the usual clef in the next bar', () => {
    const doc = score(
      [note(pitch('G', 2)), '<attributes><clef><sign>G</sign><line>2</line></clef></attributes>' + note(pitch('G', 4))],
      { clef: '<clef><sign>F</sign><line>4</line></clef>' },
    )
    changeClef(doc, { part: 0, staff: '1', bars: [1], found: { sign: 'F', line: 4 }, usual: { sign: 'G', line: 2 } })
    expect(doc.getElementsByTagName('clef')).toHaveLength(1)
    expect(measures(parts(doc)[0])[1].getElementsByTagName('attributes')).toHaveLength(0)
    expect(names(doc, 2)).toEqual(['G4'])
  })

  it('leaves other bars alone', () => {
    const doc = score([note(pitch('G', 2)), note(pitch('G', 4))])
    changeClef(doc, { part: 0, staff: '1', bars: [1], found: { sign: 'F', line: 4 }, usual: { sign: 'G', line: 2 } })
    expect(names(doc, 2)).toEqual(['G4'])
  })
})

describe('setRestCount', () => {
  const rest = (extra = '') => `${extra}<note><rest measure="yes"/><duration>4</duration></note>`
  const multi = (n: number) => rest(`<attributes><measure-style><multiple-rest>${n}</multiple-rest></measure-style></attributes>`)

  function restScore(count: number) {
    return score([note(pitch('C', 5)), multi(count), ...Array(count - 1).fill(rest()), note(pitch('D', 5))])
  }

  it('adds bars of rest after the rest and numbers bars again', () => {
    const doc = restScore(3)
    expect(setRestCount(doc, 2, 5)).toBe(2)
    const bars = measures(parts(doc)[0])
    expect(bars).toHaveLength(7)
    expect(bars.map((m) => m.getAttribute('number'))).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    expect(bars[1].getElementsByTagName('multiple-rest')[0].textContent).toBe('5')
    expect(bars[6].getElementsByTagName('step')[0].textContent).toBe('D') // the music after the rest
    // Added bars are plain rests, not a second multi-bar rest
    expect(doc.getElementsByTagName('multiple-rest')).toHaveLength(1)
  })

  it('removes bars when the rest is shorter', () => {
    const doc = restScore(4)
    expect(setRestCount(doc, 2, 2)).toBe(-2)
    const bars = measures(parts(doc)[0])
    expect(bars).toHaveLength(4)
    expect(bars[3].getElementsByTagName('step')[0].textContent).toBe('D')
  })

  it('does nothing to a bar without a multi-bar rest', () => {
    const doc = restScore(2)
    expect(setRestCount(doc, 1, 5)).toBe(0)
    expect(measures(parts(doc)[0])).toHaveLength(4)
  })
})

describe('editing a note', () => {
  it('moves a note up and down a line or space, across octaves', () => {
    const doc = score([note(pitch('B', 4)) + note(pitch('C', 5))])
    moveNote(doc, { part: 0, bar: 1, index: 0 }, 1)
    moveNote(doc, { part: 0, bar: 1, index: 1 }, -1)
    expect(names(doc, 1)).toEqual(['C5', 'B4'])
  })

  it('a moved note takes the key signature, and loses its old accidental', () => {
    const doc = score([note(pitch('G', 4, 1), '<accidental>sharp</accidental>')], { fifths: -1 })
    moveNote(doc, { part: 0, bar: 1, index: 0 }, 2) // G♯ -> B, which is flat in F major
    expect(names(doc, 1)).toEqual(['B♭4'])
    expect(findNote(doc, { part: 0, bar: 1, index: 0 })?.getElementsByTagName('accidental')).toHaveLength(0)
  })

  it('adds a sharp, flat or natural, printed and sounding', () => {
    const doc = score([note(pitch('B', 4, -1))], { fifths: -1 })
    const ref = { part: 0, bar: 1, index: 0 }
    setAccidental(doc, ref, 'natural')
    expect(names(doc, 1)).toEqual(['B4'])
    setAccidental(doc, ref, 'sharp')
    expect(names(doc, 1)).toEqual(['B♯4'])
    const xml = serializeScore(doc)
    expect(xml).toContain('<accidental>sharp</accidental>')
    // MusicXML order: the accidental comes after <type>
    expect(xml.indexOf('<type>')).toBeLessThan(xml.indexOf('<accidental>'))
  })

  it('keeps homr’s note positions (the imgpos comments)', () => {
    const doc = score([note(pitch('C', 5))])
    moveNote(doc, { part: 0, bar: 1, index: 0 }, 1)
    expect(serializeScore(doc)).toContain('imgpos: 10, 20')
  })

  it('ignores a note that isn’t there', () => {
    const doc = score([note(pitch('C', 5))])
    moveNote(doc, { part: 0, bar: 4, index: 0 }, 1)
    expect(noteName(doc, { part: 0, bar: 4, index: 0 })).toBe('')
  })
})
