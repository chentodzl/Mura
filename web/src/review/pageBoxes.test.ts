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

  it('has no box for a bar without positions when there is no room to place it', () => {
    // Bar 3's rest comes after the last notes on page 1
    expect(pageBoxes(doc).map((box) => box.bar)).toEqual([1, 2, 4])
  })

  describe('full-bar rests, which homr gives no positions', () => {
    const rest = (bars = 0) =>
      `${bars ? `<attributes><measure-style><multiple-rest>${bars}</multiple-rest></measure-style></attributes>` : ''}<note><rest measure="yes"/><duration>4</duration></note>`
    const line = '<print new-system="yes"/>'
    const boxesOf = (...bars: string[]) =>
      pageBoxes(
        parseScore(
          `<score-partwise><part-list/><part id="P1">${bars.map((body, i) => `<measure number="${i + 1}">${body}</measure>`).join('')}</part></score-partwise>`,
        ),
      )

    it('sit between the bars either side, on the same line', () => {
      const boxes = boxesOf(`${at(100, 400)}${at(200, 420)}`, rest(), `${at(600, 390)}${at(700, 400)}`)
      expect(boxes[1]).toEqual({ bar: 2, page: 0, left: 240, top: 390, right: 560, bottom: 420 })
    })

    it('share the space when there are two in a row', () => {
      const boxes = boxesOf(at(100, 400), rest(), rest(), at(700, 400))
      expect(boxes.map(({ bar, left, right }) => [bar, left, right])).toEqual([
        [1, 100, 100],
        [2, 160, 400],
        [3, 400, 640],
        [4, 700, 700],
      ])
    })

    it('a multi-bar rest at the end of a line is one box, reaching the edge of the music', () => {
      const boxes = boxesOf(at(100, 400), at(500, 400), rest(3), rest(), rest(), `${line}${at(900, 800)}`)
      expect(boxes.map((box) => box.bar)).toEqual([1, 2, 3, 6])
      expect(boxes[2]).toMatchObject({ bar: 3, left: 540, right: 860, top: 400, bottom: 400 })
    })

    it('a rest at the start of a line reaches back to the left edge of the music', () => {
      const boxes = boxesOf(`${at(100, 400)}${at(900, 400)}`, `${line}${rest()}`, at(500, 800))
      expect(boxes[1]).toMatchObject({ bar: 2, left: 140, right: 460, top: 800, bottom: 800 })
    })

    it('get no box on a line with no notes to place them by', () => {
      const boxes = boxesOf(at(100, 400), `${line}${rest()}`, `${line}${at(100, 900)}`)
      expect(boxes.map((box) => box.bar)).toEqual([1, 3])
    })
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
