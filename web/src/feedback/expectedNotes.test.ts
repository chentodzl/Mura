import { describe, expect, it } from 'vitest'
import { parseScore } from '../review/scoreEdit'
import { expectedMusic, secondsAt } from './expectedNotes'

// A one-part score; each bar is the inside of a <measure>
function score(...bars: string[]) {
  const measures = bars.map((bar, i) => `<measure number="${i + 1}">${bar}</measure>`).join('')
  return parseScore(
    `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/></part-list>` +
      `<part id="P1">${measures}</part></score-partwise>`,
  )
}

function time(beats: number, beatType: number, divisions = 2) {
  return `<attributes><divisions>${divisions}</divisions><time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time></attributes>`
}

// A note: "C4", "F#4", "Bb3"; duration in divisions; extra goes inside <note>
function n(name: string, duration: number, extra = '') {
  const [, step, accidental, octave] = name.match(/^([A-G])([#b]?)(\d)$/)!
  const alter = accidental === '#' ? '<alter>1</alter>' : accidental === 'b' ? '<alter>-1</alter>' : ''
  return `<note>${extra.includes('<chord') ? '<chord/>' : ''}<pitch><step>${step}</step>${alter}<octave>${octave}</octave></pitch><duration>${duration}</duration>${extra.replace('<chord/>', '')}</note>`
}

function rest(duration: number) {
  return `<note><rest/><duration>${duration}</duration></note>`
}

const pitches = (doc: Document) => expectedMusic(doc).notes.map((note) => note.pitch)
const starts = (doc: Document) => expectedMusic(doc).notes.map((note) => note.start)

describe('expectedMusic', () => {
  it('gives each note its bar, start, length and written pitch', () => {
    // divisions 2: a quarter note lasts 2
    const doc = score(time(4, 4) + n('C4', 2) + n('D4', 2) + n('E4', 4), n('F#4', 8))
    expect(expectedMusic(doc)).toEqual({
      bars: [
        { bar: 1, start: 0, length: 4 },
        { bar: 2, start: 4, length: 4 },
      ],
      notes: [
        { bar: 1, start: 0, length: 1, pitch: 60 },
        { bar: 1, start: 1, length: 1, pitch: 62 },
        { bar: 1, start: 2, length: 2, pitch: 64 },
        { bar: 2, start: 4, length: 4, pitch: 66 },
      ],
      beatType: 4,
    })
  })

  it('reads flats, octaves and the alter homr writes after the octave', () => {
    const homrStyle = '<note><pitch><step>B</step><octave>3</octave><alter>-1</alter></pitch><duration>2</duration></note>'
    const doc = score(time(4, 4) + n('Bb3', 2) + homrStyle + n('A5', 2) + n('C#6', 2))
    expect(pitches(doc)).toEqual([58, 58, 81, 85])
  })

  it('leaves rests out but keeps their time', () => {
    const doc = score(time(4, 4) + rest(2) + n('C4', 2) + rest(4))
    expect(expectedMusic(doc).notes).toEqual([{ bar: 1, start: 1, length: 1, pitch: 60 }])
  })

  it('counts in clicks of the time signature: eighth notes in 6/8', () => {
    // divisions 2: an eighth note lasts 1
    const doc = score(time(6, 8) + n('C4', 3) + n('D4', 3), n('E4', 6))
    const music = expectedMusic(doc)
    expect(music.beatType).toBe(8)
    expect(music.bars.map((bar) => [bar.start, bar.length])).toEqual([[0, 6], [6, 6]])
    expect(music.notes.map((note) => [note.start, note.length])).toEqual([[0, 3], [3, 3], [6, 6]])
  })

  it('handles a time signature change, still counting the first one’s clicks', () => {
    const doc = score(time(4, 4) + n('C4', 8), time(3, 4) + n('D4', 6), n('E4', 6))
    expect(expectedMusic(doc).bars.map((bar) => bar.start)).toEqual([0, 4, 7])
  })

  it('places triplets evenly', () => {
    // divisions 6: an eighth-note triplet lasts 2
    const doc = score(time(1, 4, 6) + n('C4', 2) + n('D4', 2) + n('E4', 2))
    for (const [actual, wanted] of starts(doc).map((start, i) => [start, i / 3])) {
      expect(actual).toBeCloseTo(wanted, 9)
    }
  })

  it('puts a pickup bar before the music starts, over the last count-in clicks', () => {
    const doc = score(time(4, 4) + n('G4', 2), n('C5', 8))
    const music = expectedMusic(doc)
    expect(music.bars).toEqual([
      { bar: 1, start: -1, length: 1 },
      { bar: 2, start: 0, length: 4 },
    ])
    expect(music.notes.map((note) => note.start)).toEqual([-1, 0])
  })

  it('keeps later bars in place when a bar’s notes don’t add up', () => {
    // Bar 2 adds up to 3 beats (a misread note), bar 3 still starts on beat 8
    const doc = score(time(4, 4) + n('C4', 8), n('D4', 2) + n('E4', 4), n('F4', 8))
    expect(expectedMusic(doc).bars.map((bar) => bar.start)).toEqual([0, 4, 8])
    expect(starts(doc)).toEqual([0, 4, 5, 8])
  })

  it('squeezes in a bar whose notes add up to too much, keeping them all in order', () => {
    // Bar 1 adds up to 8 beats: everything is squeezed to half
    const doc = score(time(4, 4) + n('C4', 4) + n('D4', 4) + n('E4', 4) + n('F4', 4), n('G4', 8))
    const music = expectedMusic(doc)
    expect(music.notes.map((note) => [note.start, note.length])).toEqual([
      [0, 1], [1, 1], [2, 1], [3, 1], [4, 4],
    ])
  })

  it('joins tied notes into one, even across a bar line', () => {
    const tieStart = '<tie type="start"/>'
    const tieStop = '<tie type="stop"/>'
    const doc = score(time(4, 4) + n('C4', 4) + n('D4', 4, tieStart), n('D4', 2, tieStop) + n('E4', 6))
    expect(expectedMusic(doc).notes).toEqual([
      { bar: 1, start: 0, length: 2, pitch: 60 },
      { bar: 1, start: 2, length: 3, pitch: 62 },
      { bar: 2, start: 5, length: 3, pitch: 64 },
    ])
  })

  it('doesn’t join a tie to a different note (a misread tie)', () => {
    const doc = score(time(4, 4) + n('C4', 4, '<tie type="start"/>') + n('D4', 4, '<tie type="stop"/>'))
    expect(pitches(doc)).toEqual([60, 62])
  })

  it('keeps the top note of a chord', () => {
    const doc = score(time(4, 4) + n('C4', 4) + n('E4', 4, '<chord/>') + n('D4', 4))
    expect(expectedMusic(doc).notes.map((note) => [note.start, note.pitch])).toEqual([[0, 64], [2, 62]])
  })

  it('plays one note at a time when voices overlap', () => {
    // Voice 2 (after <backup>) starts while voice 1's half note still sounds
    const doc = score(
      time(4, 4) +
        n('C5', 4, '<voice>1</voice>') + n('D5', 4, '<voice>1</voice>') +
        '<backup><duration>6</duration></backup>' +
        n('G4', 2, '<voice>2</voice>'),
    )
    expect(expectedMusic(doc).notes.map((note) => [note.start, note.length, note.pitch])).toEqual([
      [0, 1, 72], // cut short when the G starts
      [1, 1, 67],
      [2, 2, 74],
    ])
  })

  it('reads only the first part’s top staff', () => {
    const doc = score(
      time(4, 4) + n('C5', 8, '<staff>1</staff>') + '<backup><duration>8</duration></backup>' +
        n('C3', 8, '<staff>2</staff>'),
    )
    expect(pitches(doc)).toEqual([72])
  })

  it('leaves out grace notes and cue notes', () => {
    const grace = '<note><grace/><pitch><step>B</step><octave>4</octave></pitch></note>'
    const doc = score(time(2, 4) + grace + n('C5', 2) + n('D5', 2, '<cue/>'))
    expect(expectedMusic(doc).notes).toEqual([{ bar: 1, start: 0, length: 1, pitch: 72 }])
  })

  it('treats a <forward> as a gap', () => {
    const doc = score(time(4, 4) + n('C4', 2) + '<forward><duration>4</duration></forward>' + n('D4', 2))
    expect(starts(doc)).toEqual([0, 3])
  })

  it('reads a sheet with no music as empty', () => {
    expect(expectedMusic(parseScore('<score-partwise/>'))).toEqual({ bars: [], notes: [], beatType: 4 })
  })
})

describe('secondsAt', () => {
  it('turns beats into seconds on the take’s clock', () => {
    expect(secondsAt(0, 90, 5)).toBe(5)
    expect(secondsAt(3, 90, 5)).toBe(7)
    expect(secondsAt(-1, 60, 5)).toBe(4) // a pickup note, before the music starts
  })
})
