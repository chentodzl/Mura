import { describe, expect, it } from 'vitest'
import { checkScore, mergePages } from './scoreXml'

// A note in homr's style. Durations are in divisions; these scores use 1 division = a quarter.
const note = (duration: number, extra = '') =>
  `<note>${extra}<pitch><step>C</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice></note>`

const clef = (sign: string, line: number) => `<clef><sign>${sign}</sign><line>${line}</line></clef>`

function score(measures: string[], { beats = 4, firstClef = clef('G', 2) } = {}) {
  const bars = measures
    .map((body, i) => {
      const attributes =
        i === 0
          ? `<attributes><divisions>1</divisions><time><beats>${beats}</beats><beat-type>4</beat-type></time>${firstClef}</attributes>`
          : ''
      return `<measure number="${i + 1}">${attributes}${body}</measure>`
    })
    .join('')
  return `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${bars}</part></score-partwise>`
}

const fullBar = note(4)

describe('checkScore', () => {
  it('counts the bars', () => {
    expect(checkScore(score([fullBar, fullBar, fullBar])).bars).toBe(3)
  })

  it('is sure about bars whose notes add up', () => {
    expect(checkScore(score([fullBar, note(2) + note(1) + note(1), fullBar])).unsure).toEqual([])
  })

  it('flags a bar whose notes add up to too much or too little', () => {
    // homr reading 16ths as 32nds makes a bar come up short
    const unsure = checkScore(score([fullBar, note(2) + note(1), note(4) + note(1), fullBar])).unsure
    expect(unsure).toEqual([
      { bar: 2, reasons: ['rhythm'] },
      { bar: 3, reasons: ['rhythm'] },
    ])
  })

  it('lets the first and last bars be short (pickup bars)', () => {
    expect(checkScore(score([note(1), fullBar, note(3)])).unsure).toEqual([])
  })

  it('still flags a first or last bar that is too long', () => {
    expect(checkScore(score([note(5), fullBar])).unsure).toEqual([{ bar: 1, reasons: ['rhythm'] }])
  })

  it('counts chord notes once and skips grace notes', () => {
    const chord = note(4) + note(4, '<chord/>')
    const grace = `<note><grace/><pitch><step>D</step><octave>5</octave></pitch><voice>1</voice></note>` + note(4)
    expect(checkScore(score([chord, grace])).unsure).toEqual([])
  })

  it('adds up each voice on its own, gaps included', () => {
    const twoVoices =
      note(2) + note(2) + '<backup><duration>4</duration></backup>' +
      note(2).replace('<voice>1', '<voice>2') + '<forward><duration>2</duration></forward>'
    expect(checkScore(score([twoVoices, fullBar])).unsure).toEqual([])
  })

  it('uses the time signature', () => {
    expect(checkScore(score([note(3), note(3), note(3)], { beats: 3 })).unsure).toEqual([])
    expect(checkScore(score([note(3), note(4), note(3)], { beats: 3 })).unsure).toEqual([
      { bar: 2, reasons: ['rhythm'] },
    ])
  })

  it('flags bars in a different clef from the rest of the piece', () => {
    // Like Jayden Normal: a shadow made homr read the first line in bass clef
    const bars = [fullBar, fullBar, `<attributes>${clef('G', 2)}</attributes>${fullBar}`, fullBar, fullBar]
    const unsure = checkScore(score(bars, { firstClef: clef('F', 4) })).unsure
    expect(unsure).toEqual([
      { bar: 1, reasons: ['clef'] },
      { bar: 2, reasons: ['clef'] },
    ])
  })

  it('flags a multi-bar rest, and skips the rhythm of the bars it covers', () => {
    const multiRest =
      '<attributes><measure-style><multiple-rest>3</multiple-rest></measure-style></attributes>' +
      '<note><rest measure="yes"/><duration>4</duration><voice>1</voice></note>'
    const restBar = '<note><rest measure="yes"/><duration>1</duration><voice>1</voice></note>'
    const unsure = checkScore(score([fullBar, multiRest, restBar, restBar, fullBar])).unsure
    expect(unsure).toEqual([{ bar: 2, reasons: ['multi-rest'] }])
  })

  it('lists a bar once with all its reasons', () => {
    // Bar 1: too long, and in bass clef while the rest is treble
    const bars = [note(5), fullBar, `<attributes>${clef('G', 2)}</attributes>${fullBar}`, fullBar, fullBar]
    const unsure = checkScore(score(bars, { firstClef: clef('F', 4) })).unsure
    expect(unsure[0]).toEqual({ bar: 1, reasons: ['rhythm', 'clef'] })
  })
})

describe('mergePages', () => {
  const page = (...bars: string[]) => score(bars)

  it('keeps a single page as it is', () => {
    const merged = new DOMParser().parseFromString(mergePages([page(fullBar, fullBar)]), 'application/xml')
    const numbers = Array.from(merged.getElementsByTagName('measure')).map((m) => m.getAttribute('number'))
    expect(numbers).toEqual(['1', '2'])
    expect(merged.getElementsByTagName('note')).toHaveLength(2)
  })

  it("clears homr's made-up instrument names, so the sheet doesn't print them", () => {
    // How homr names a one-staff part, whatever the instrument
    const named = (xml: string) =>
      xml.replace(
        '<score-part id="P1"/>',
        '<score-part id="P1"><part-name>Voice</part-name><score-instrument id="P1-I1"><instrument-name>Voice</instrument-name></score-instrument></score-part>',
      )
    for (const pages of [[named(page(fullBar))], [named(page(fullBar)), named(page(fullBar))]]) {
      const merged = new DOMParser().parseFromString(mergePages(pages), 'application/xml')
      const partName = merged.getElementsByTagName('part-name')
      expect(partName).toHaveLength(1) // MusicXML needs it, so it stays, empty
      expect(partName[0].textContent).toBe('')
      expect(merged.getElementsByTagName('instrument-name')[0].textContent).toBe('')
    }
  })

  it('joins later pages onto the first, numbering bars again', () => {
    const merged = new DOMParser().parseFromString(
      mergePages([page(fullBar, fullBar), page(fullBar), page(fullBar, fullBar)]),
      'application/xml',
    )
    const numbers = Array.from(merged.getElementsByTagName('measure')).map((m) => m.getAttribute('number'))
    expect(numbers).toEqual(['1', '2', '3', '4', '5'])
    expect(merged.getElementsByTagName('part')).toHaveLength(1)
  })

  it('starts each later page on a new page, like the original', () => {
    const merged = new DOMParser().parseFromString(
      mergePages([page(fullBar), page(fullBar, fullBar)]),
      'application/xml',
    )
    const measures = merged.getElementsByTagName('measure')
    expect(measures[0].getElementsByTagName('print')).toHaveLength(0)
    expect(measures[1].firstElementChild?.tagName).toBe('print')
    expect(measures[1].firstElementChild?.getAttribute('new-page')).toBe('yes')
    expect(measures[2].getElementsByTagName('print')).toHaveLength(0)
  })

  it('keeps a page break on a bar homr already marked as a new line', () => {
    const second = page(fullBar).replace('<measure number="1">', '<measure number="1"><print new-system="yes"/>')
    const merged = new DOMParser().parseFromString(mergePages([page(fullBar), second]), 'application/xml')
    const prints = merged.getElementsByTagName('measure')[1].getElementsByTagName('print')
    expect(prints).toHaveLength(1)
    expect(prints[0].getAttribute('new-page')).toBe('yes')
    expect(prints[0].getAttribute('new-system')).toBe('yes')
  })

  it('makes a score the unsure-bar check can read', () => {
    const merged = mergePages([page(fullBar, note(1) + note(1)), page(fullBar, fullBar)])
    expect(checkScore(merged)).toEqual({ bars: 4, unsure: [{ bar: 2, reasons: ['rhythm'] }] })
  })
})
