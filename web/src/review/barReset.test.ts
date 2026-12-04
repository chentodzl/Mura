import { describe, expect, it } from 'vitest'
import { barMatches, resetBar } from './barReset'
import { parseScore, setLength } from './scoreEdit'

const score = (bar2: string, divisions = 1) =>
  parseScore(
    `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>${divisions}</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>5</octave></pitch><duration>${4 * divisions}</duration><voice>1</voice><type>whole</type></note></measure><measure number="2">${bar2}</measure></part></score-partwise>`,
  )
const note = (step: string, duration: number, type: string) =>
  `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`

describe('resetBar', () => {
  it('puts a changed bar back and leaves the others alone', () => {
    const start = score(note('D', 3, 'half'))
    const doc = score(note('E', 4, 'whole'))
    doc.getElementsByTagName('step')[0].textContent = 'G' // a change in bar 1 too
    expect(barMatches(doc, start, 2)).toBe(false)

    resetBar(doc, start, 2)
    expect(barMatches(doc, start, 2)).toBe(true)
    expect(doc.getElementsByTagName('step')[1].textContent).toBe('D')
    expect(doc.getElementsByTagName('step')[0].textContent).toBe('G') // bar 1 keeps its change
  })

  it('scales the bar back in when the part has since been written in smaller steps', () => {
    const start = score(note('D', 4, 'whole'))
    const doc = parseScore(new XMLSerializer().serializeToString(start))
    setLength(doc, { part: 0, bar: 2, index: 0 }, '16th', false) // needs 4 steps a quarter
    expect(doc.getElementsByTagName('divisions')[0].textContent).toBe('4')

    resetBar(doc, start, 2)
    expect(doc.getElementsByTagName('measure')[1].getElementsByTagName('duration')[0].textContent).toBe('16') // a whole note, in 4 steps a quarter
  })
})
