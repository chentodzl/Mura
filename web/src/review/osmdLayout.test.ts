import { describe, expect, it } from 'vitest'
import { barAt, noteKey, parseNoteKey, readLayout, type OsmdLike } from './osmdLayout'
import { parseScore } from './scoreEdit'

// A drawing group that reports a fixed place on screen
function placed(left: number, top: number, width: number, height: number) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  element.getBoundingClientRect = () => ({ left, top, width, height }) as DOMRect
  return element
}

const doc = parseScore(`<score-partwise><part-list/><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions></attributes>
    <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration></note>
    <note><rest/><duration>1</duration></note>
    <note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration></note></measure>
  <measure number="2"><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration></note></measure>
</part></score-partwise>`)

const instrument = { Staves: [] as unknown[] }
const staff = { ParentInstrument: instrument }
instrument.Staves.push(staff)

const drawnNote = (onset: number, halfTone: number, group: Element, rest = false) => ({
  getSVGGElement: () => group,
  sourceNote: { isRest: () => rest, halfTone, ParentVoiceEntry: { Timestamp: { RealValue: onset } } },
})

const c5 = placed(130, 60, 10, 8)
const e5 = placed(190, 55, 10, 8)
const g5 = placed(330, 50, 10, 8)

const osmd: OsmdLike = {
  Sheet: { Instruments: [instrument] },
  GraphicSheet: {
    MeasureList: [
      [{
        getSVGGElement: () => placed(110, 40, 150, 60),
        parentSourceMeasure: { measureListIndex: 0 },
        ParentStaff: staff,
        staffEntries: [
          { graphicalVoiceEntries: [{ notes: [drawnNote(0, 60, c5)] }] },
          { graphicalVoiceEntries: [{ notes: [drawnNote(0.5, 999, placed(0, 0, 1, 1), true)] }] },
          { graphicalVoiceEntries: [{ notes: [drawnNote(0.75, 64, e5)] }] },
        ],
      }],
      [{
        getSVGGElement: () => placed(260, 40, 150, 60),
        parentSourceMeasure: { measureListIndex: 1 },
        ParentStaff: staff,
        staffEntries: [{ graphicalVoiceEntries: [{ notes: [drawnNote(0, 67, g5)] }] }],
      }],
    ],
  },
}

const origin = placed(100, 20, 800, 600)

describe('readLayout', () => {
  it('finds each bar on screen, relative to the sheet', () => {
    const { bars } = readLayout(osmd, doc, origin)
    expect(bars.get(1)).toEqual({ left: 10, top: 20, width: 150, height: 60 })
    expect(bars.get(2)).toEqual({ left: 160, top: 20, width: 150, height: 60 })
  })

  it('finds each note and marks its drawing with the note it belongs to', () => {
    const { notes } = readLayout(osmd, doc, origin)
    // Bar 1: the C is note 0, the rest is note 1, the E is note 2
    expect([...notes.keys()]).toEqual(['0:1:0', '0:1:1', '0:1:2', '0:2:0'])
    expect(notes.get('0:1:2')).toEqual({ left: 90, top: 35, width: 10, height: 8 })
    expect(e5.getAttribute('data-note')).toBe('0:1:2')
    expect(g5.getAttribute('data-note')).toBe('0:2:0')
  })

  it('copes with a drawing that has no measures yet', () => {
    expect(readLayout({}, doc, origin)).toEqual({ bars: new Map(), notes: new Map() })
  })
})

describe('chords', () => {
  it('gives each chord note its own notehead, lowest to lowest', () => {
    const chordDoc = parseScore(`<score-partwise><part-list/><part id="P1"><measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note>
      <note><chord/><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration></note></measure></part></score-partwise>`)
    const group = placed(120, 40, 12, 40)
    const lowHead = placed(120, 70, 10, 8) // lower on the page = lower note
    const highHead = placed(120, 62, 10, 8)
    for (const head of [highHead, lowHead]) {
      head.setAttribute('class', 'vf-notehead')
      group.appendChild(head)
    }
    const chordOsmd: OsmdLike = {
      Sheet: { Instruments: [instrument] },
      GraphicSheet: {
        MeasureList: [[{
          getSVGGElement: () => placed(110, 40, 150, 60),
          parentSourceMeasure: { measureListIndex: 0 },
          ParentStaff: staff,
          staffEntries: [{ graphicalVoiceEntries: [{ notes: [drawnNote(0, 64, group), drawnNote(0, 60, group)] }] }],
        }]],
      },
    }
    const { notes } = readLayout(chordOsmd, chordDoc, origin)
    expect(lowHead.getAttribute('data-note')).toBe('0:1:0') // the C
    expect(highHead.getAttribute('data-note')).toBe('0:1:1') // the E
    expect(notes.get('0:1:0')).toEqual({ left: 20, top: 50, width: 10, height: 8 })
  })
})

describe('helpers', () => {
  it('finds the bar under a point', () => {
    const layout = readLayout(osmd, doc, origin)
    expect(barAt(layout, 50, 50)).toBe(1)
    expect(barAt(layout, 200, 30)).toBe(2)
    expect(barAt(layout, 500, 50)).toBeNull()
  })

  it('turns note references into keys and back', () => {
    expect(parseNoteKey(noteKey({ part: 1, bar: 12, index: 3 }))).toEqual({ part: 1, bar: 12, index: 3 })
  })
})
