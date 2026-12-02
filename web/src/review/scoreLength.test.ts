import { describe, expect, it } from 'vitest'
import { barBeats, isRest, noteLength, parseScore, serializeScore, setLength, voiceBeats, type NoteRef } from './scoreEdit'

// homr's style: divisions in the first bar, each note with type, voice, staff and beams
const n = (step: string, duration: number, type: string, beams: string[] = [], extra = '') =>
  `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${extra}<staff>1</staff>${beams
    .map((value, i) => `<beam number="${i + 1}">${value}</beam>`)
    .join('')}</note>`

function bar(divisions: number, beats: number, body: string) {
  return parseScore(
    `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>${divisions}</divisions><time><beats>${beats}</beats><beat-type>4</beat-type></time></attributes>${body}</measure></part></score-partwise>`,
  )
}

const ref = (index: number): NoteRef => ({ part: 0, bar: 1, index })
const notesOf = (doc: Document) => Array.from(doc.getElementsByTagName('note'))
const beams = (note: Element) =>
  Array.from(note.getElementsByTagName('beam')).map((beam) => `${beam.getAttribute('number')}:${beam.textContent}`)

// Bar 50 of the test sheet, in 2/4 (4 divisions a quarter): the first note was read
// as a 32nd but is a 16th, so the bar is an eighth of a beat short
const bar50 = () =>
  bar(
    8,
    2,
    n('C', 1, '32nd', ['begin', 'forward hook', 'forward hook']) +
      n('B', 4, 'eighth', ['continue']) +
      n('C', 2, '16th', ['end', 'backward hook']) +
      n('G', 4, 'eighth', ['begin']) +
      n('E', 4, 'eighth', ['end']),
  )

describe('voiceBeats', () => {
  it('counts gaps (<forward>) in the voice, like the check for bars that don’t add up', () => {
    const doc = bar(4, 2, n('C', 4, 'quarter') + '<forward><duration>2</duration></forward>' + n('D', 2, 'eighth'))
    expect(voiceBeats(doc, ref(0))).toEqual({ beats: 2, expected: 2 })
  })

  it('counts in the time signature’s beats: eighths in 6/8', () => {
    const doc = parseScore(
      `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>6</beats><beat-type>8</beat-type></time></attributes>${n('C', 3, 'quarter', [], '<dot/>')}${n('D', 2, 'quarter')}</measure></part></score-partwise>`,
    )
    expect(voiceBeats(doc, ref(0))).toEqual({ beats: 5, expected: 6 })
  })
})

describe('barBeats', () => {
  it('counts the voice that doesn’t add up, so the count shows what’s wrong', () => {
    const voice2 = n('E', 3, 'quarter').replace('<voice>1</voice>', '<voice>2</voice>')
    const doc = bar(1, 4, n('C', 4, 'whole') + '<backup><duration>4</duration></backup>' + voice2)
    expect(barBeats(doc, 1)).toEqual({ beats: 3, expected: 4 })
  })

  it('shows the full bar when every voice adds up', () => {
    expect(barBeats(bar(1, 4, n('C', 4, 'whole')), 1)).toEqual({ beats: 4, expected: 4 })
  })
})

describe('setLength', () => {
  it('fixes a 32nd read for a 16th, beams and all, so the bar adds up', () => {
    const doc = bar50()
    expect(voiceBeats(doc, ref(0))).toEqual({ beats: 1.875, expected: 2 })

    setLength(doc, ref(0), '16th', false)
    const first = notesOf(doc)[0]
    expect(first.getElementsByTagName('type')[0].textContent).toBe('16th')
    expect(first.getElementsByTagName('duration')[0].textContent).toBe('2')
    expect(beams(first)).toEqual(['1:begin', '2:forward hook'])
    expect(beams(notesOf(doc)[2])).toEqual(['1:end', '2:backward hook'])
    expect(voiceBeats(doc, ref(0))).toEqual({ beats: 2, expected: 2 })
    expect(noteLength(doc, ref(0))).toEqual({ length: '16th', dotted: false })
  })

  it('joins beams between neighbours that now share them', () => {
    const doc = bar(4, 1, n('C', 1, '16th', ['begin', 'begin']) + n('D', 1, '16th', ['continue', 'end']) + n('E', 2, 'eighth', ['end']))
    setLength(doc, ref(2), '16th', false)
    expect(notesOf(doc).map(beams)).toEqual([
      ['1:begin', '2:begin'],
      ['1:continue', '2:continue'],
      ['1:end', '2:end'],
    ])
  })

  it('splits the beam around a note that is now a quarter, leaving flags', () => {
    const doc = bar(4, 2, n('C', 1, '16th', ['begin', 'forward hook']) + n('D', 2, 'eighth', ['continue']) + n('E', 1, '16th', ['end', 'backward hook']))
    setLength(doc, ref(1), 'quarter', false)
    expect(notesOf(doc).map(beams)).toEqual([[], [], []])
  })

  it('adds or takes away a dot', () => {
    const doc = bar(4, 1, n('C', 2, 'eighth', ['begin']) + n('D', 2, 'eighth', ['end']))
    setLength(doc, ref(0), 'eighth', true)
    const first = notesOf(doc)[0]
    expect(first.getElementsByTagName('duration')[0].textContent).toBe('3')
    expect(first.getElementsByTagName('dot')).toHaveLength(1)
    // The dot comes straight after the type, as MusicXML wants
    expect(first.getElementsByTagName('type')[0].nextElementSibling?.tagName).toBe('dot')
    expect(noteLength(doc, ref(0))).toEqual({ length: 'eighth', dotted: true })

    setLength(doc, ref(0), 'eighth', false)
    expect(first.getElementsByTagName('dot')).toHaveLength(0)
  })

  it('writes the score in smaller steps when a note is too short for them', () => {
    const doc = bar(1, 4, n('C', 1, 'quarter') + n('D', 1, 'quarter') + n('E', 2, 'half'))
    setLength(doc, ref(0), '16th', false)
    expect(doc.getElementsByTagName('divisions')[0].textContent).toBe('4')
    expect(notesOf(doc).map((note) => note.getElementsByTagName('duration')[0].textContent)).toEqual(['1', '4', '8'])
  })

  it('keeps a triplet a triplet', () => {
    const triplet = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>'
    const doc = bar(12, 1, n('C', 2, '16th', ['begin', 'begin'], triplet) + n('D', 2, '16th', ['continue', 'continue'], triplet) + n('E', 2, '16th', ['end', 'end'], triplet))
    setLength(doc, ref(0), 'eighth', false)
    expect(notesOf(doc)[0].getElementsByTagName('duration')[0].textContent).toBe('4')
    expect(notesOf(doc)[0].getElementsByTagName('time-modification')).toHaveLength(1)
  })

  it('changes every note of a chord together', () => {
    const chordNote = n('E', 1, 'eighth', ['begin']).replace('<pitch>', '<chord/><pitch>')
    const doc = bar(2, 1, n('C', 1, 'eighth', ['begin']) + chordNote + n('G', 1, 'eighth', ['end']))
    setLength(doc, ref(1), 'quarter', false) // tapped the chord's upper note
    const [low, high] = notesOf(doc)
    for (const note of [low, high]) {
      expect(note.getElementsByTagName('type')[0].textContent).toBe('quarter')
      expect(note.getElementsByTagName('duration')[0].textContent).toBe('2')
      expect(beams(note)).toEqual([])
    }
  })

  it('keeps the next voice starting at the beginning of the bar', () => {
    // 8 steps a quarter: voice 1 has a 32nd (1) and an eighth (4), then goes back 5 steps
    const voice2 = n('E', 8, 'quarter').replace('<voice>1</voice>', '<voice>2</voice>')
    const doc = bar(8, 1, n('C', 1, '32nd') + n('D', 4, 'eighth') + '<backup><duration>5</duration></backup>' + voice2)
    setLength(doc, ref(0), '16th', false)
    expect(doc.getElementsByTagName('backup')[0].textContent).toBe('6')
    expect(serializeScore(doc)).toContain('<duration>2</duration>')
  })
})

describe('setLength on rests', () => {
  // The bar in the test sheet: 2/4, a rest read as a dotted quarter, but it's a whole-bar rest
  const restBar = () =>
    bar(2, 2, '<note><rest/><duration>3</duration><voice>1</voice><type>quarter</type><dot/><staff>1</staff></note>')
  const restOf = (doc: Document) => doc.getElementsByTagName('rest')[0]

  it('makes a whole rest a rest for the whole bar, in any time signature', () => {
    const doc = restBar()
    expect(isRest(doc, ref(0))).toBe(true)
    expect(voiceBeats(doc, ref(0))).toEqual({ beats: 1.5, expected: 2 })

    setLength(doc, ref(0), 'whole', true) // a whole-bar rest can't be dotted
    expect(restOf(doc).getAttribute('measure')).toBe('yes')
    expect(doc.getElementsByTagName('duration')[0].textContent).toBe('4') // 2 beats of 2 steps
    expect(doc.getElementsByTagName('type')).toHaveLength(0)
    expect(doc.getElementsByTagName('dot')).toHaveLength(0)
    expect(voiceBeats(doc, ref(0))).toEqual({ beats: 2, expected: 2 })
    expect(noteLength(doc, ref(0))).toEqual({ length: 'whole', dotted: false })
  })

  it('turns a whole-bar rest back into a rest of one length', () => {
    const doc = restBar()
    setLength(doc, ref(0), 'whole', false)
    setLength(doc, ref(0), 'quarter', false)
    expect(restOf(doc).hasAttribute('measure')).toBe(false)
    expect(doc.getElementsByTagName('type')[0].textContent).toBe('quarter')
    expect(noteLength(doc, ref(0))).toEqual({ length: 'quarter', dotted: false })
  })

  it('changes a rest’s length and dot like a note’s', () => {
    const doc = restBar()
    setLength(doc, ref(0), 'eighth', false)
    expect(doc.getElementsByTagName('duration')[0].textContent).toBe('1')
    expect(doc.getElementsByTagName('dot')).toHaveLength(0)
    expect(noteLength(doc, ref(0))).toEqual({ length: 'eighth', dotted: false })
  })
})
