import { describe, expect, it } from 'vitest'
import { boxOnPage, pageBoxes } from './pageBoxes'
import { parseScore } from './scoreEdit'

const at = (x: number, y: number) =>
  `<note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><!-- imgpos: ${x}, ${y} --></note>`

const doc = parseScore(`<score-partwise><part-list/><part id="P1">
  <measure number="1">${at(100, 400)}${at(180, 390)}${at(240, 410)}</measure>
  <measure number="2"><note><rest/><duration>4</duration><!-- imgpos: 400, 395 --></note></measure>
  <measure number="3"><note><rest/><duration>4</duration></note></measure>
  <measure number="4"><print new-page="yes"/>${at(90, 300)}${at(150.5, 310)}</measure>
</part></score-partwise>`)

describe('pageBoxes', () => {
  it('surrounds each bar’s notes and rests', () => {
    expect(pageBoxes(doc).slice(0, 2)).toEqual([
      { bar: 1, page: 0, left: 100, top: 390, right: 240, bottom: 410 },
      { bar: 2, page: 0, left: 400, top: 395, right: 400, bottom: 395 },
    ])
  })

  it('knows which page a bar is on from the page breaks', () => {
    expect(pageBoxes(doc).find((box) => box.bar === 4)).toEqual({
      bar: 4, page: 1, left: 90, top: 300, right: 150.5, bottom: 310,
    })
  })

  it('has no box for a bar without positions', () => {
    expect(pageBoxes(doc).map((box) => box.bar)).toEqual([1, 2, 4])
  })
})

describe('boxOnPage', () => {
  it('grows the box to cover the staff, as fractions of the page', () => {
    const box = boxOnPage({ bar: 1, page: 0, left: 100, top: 390, right: 240, bottom: 410 }, 1000, 1300)
    expect(box.left).toBeCloseTo(0.08) // 20 px margin either side
    expect(box.width).toBeCloseTo(0.18)
    expect(box.height * 1300).toBeCloseTo(70) // at least 7% of the width tall
    expect(box.top * 1300 + (box.height * 1300) / 2).toBeCloseTo(400) // centred on the notes
  })

  it('stays inside the page', () => {
    const box = boxOnPage({ bar: 1, page: 0, left: 5, top: 2, right: 990, bottom: 10 }, 1000, 1300)
    expect(box.left).toBe(0)
    expect(box.top).toBe(0)
    expect(box.left + box.width).toBeLessThanOrEqual(1)
  })
})
