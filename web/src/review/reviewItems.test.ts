import { describe, expect, it } from 'vitest'
import { barsLabel, beatsLabel, buildItems, clefName, shiftItems, startingChecks } from './reviewItems'

const note = (beats: number) =>
  `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${beats}</duration><voice>1</voice></note>`
const clef = (sign: string, line: number) => `<attributes><clef><sign>${sign}</sign><line>${line}</line></clef></attributes>`
const multiRest = (n: number) =>
  `<attributes><measure-style><multiple-rest>${n}</multiple-rest></measure-style></attributes><note><rest measure="yes"/><duration>4</duration></note>`
const rest = '<note><rest measure="yes"/><duration>4</duration></note>'

function score(bars: string[]) {
  const body = bars
    .map((b, i) => {
      const head = i === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : ''
      return `<measure number="${i + 1}">${head}${b}</measure>`
    })
    .join('')
  return `<score-partwise><part-list/><part id="P1">${body}</part></score-partwise>`
}

// Like Jayden Normal: line 1 read in bass clef, a bar with wrong rhythm, a multi-bar rest
const xml = score([
  clef('F', 4) + note(4),
  note(4),
  clef('G', 2) + note(3),
  note(4),
  note(4),
  multiRest(2),
  rest,
  note(4),
])

describe('buildItems', () => {
  it('lists each problem once, in the order of the music', () => {
    const items = buildItems(xml)
    expect(items.map((item) => [item.kind, item.bars])).toEqual([
      ['clef', [1, 2]],
      ['rhythm', [3]],
      ['multi-rest', [6]],
    ])
  })

  it('knows the wrong and usual clef, and the rest count', () => {
    const [clefItem, , restItem] = buildItems(xml)
    expect(clefItem).toMatchObject({ found: { sign: 'F', line: 4 }, usual: { sign: 'G', line: 2 }, staff: '1' })
    expect(restItem).toMatchObject({ count: 2 })
  })

  it('has nothing to check in a clean score', () => {
    expect(buildItems(score([note(4), note(4)]))).toEqual([])
  })
})

describe('startingChecks', () => {
  it('checks bars with rhythm problems for pitch and tempo only', () => {
    const checks = startingChecks(buildItems(xml))
    expect(checks.piece).toBe('everything')
    expect([...checks.bars]).toEqual([[3, 'pitch-and-tempo']])
  })
})

describe('labels', () => {
  it('names bars and clefs', () => {
    expect(barsLabel([2])).toBe('Bar 2')
    expect(barsLabel([5, 6, 7])).toBe('Bars 5–7')
    expect(clefName({ sign: 'F', line: 4 })).toBe('bass clef')
    expect(clefName({ sign: 'G', line: 2 })).toBe('treble clef')
  })
})

describe('shiftItems', () => {
  it('moves later items along when bars are added', () => {
    const items = shiftItems(buildItems(xml), 6, 3)
    expect(items.map((item) => item.bars[0])).toEqual([1, 3, 6])
    const later = shiftItems([{ kind: 'rhythm', id: 'x', bars: [9] }], 6, 3)
    expect(later[0].bars).toEqual([12])
  })
})

describe('beatsLabel', () => {
  it('writes beats as a musician says them', () => {
    expect(beatsLabel(2)).toBe('2')
    expect(beatsLabel(1.875)).toBe('1⅞')
    expect(beatsLabel(0.125)).toBe('⅛')
    expect(beatsLabel(0.75)).toBe('¾')
    expect(beatsLabel(2.1875)).toBe('2 3/16')
    expect(beatsLabel(0)).toBe('0')
  })
})
