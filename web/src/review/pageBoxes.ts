// Where each bar sits on the original photo or PDF page, from homr's note positions
// (the <!-- imgpos: x, y --> comment it writes in each note and rest).
//
// homr's positions are rough (about half land right on the note, most within a
// notehead), so a box is the area around a bar's notes, not its exact outline.
// That's enough to show "this bar" on the player's own page.

import { measures, parts } from './scoreEdit'

const IMGPOS = /imgpos:\s*(-?[\d.]+),\s*(-?[\d.]+)/

export type PageBox = { bar: number; page: number; left: number; top: number; right: number; bottom: number }

/** The boxes, in the page image's own pixels. Bars with no positions get none. */
export function pageBoxes(doc: Document): PageBox[] {
  const byBar = new Map<number, PageBox>()
  for (const part of parts(doc)) {
    let page = 0
    measures(part).forEach((measure, index) => {
      const bar = index + 1
      // mergePages starts each later page with <print new-page="yes">
      const print = measure.getElementsByTagName('print')[0]
      if (index > 0 && print?.getAttribute('new-page') === 'yes') page += 1

      const walker = doc.createTreeWalker(measure, NodeFilter.SHOW_COMMENT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const match = IMGPOS.exec(node.nodeValue ?? '')
        if (!match) continue
        const x = Number(match[1])
        const y = Number(match[2])
        const box = byBar.get(bar)
        if (box) {
          box.left = Math.min(box.left, x)
          box.right = Math.max(box.right, x)
          box.top = Math.min(box.top, y)
          box.bottom = Math.max(box.bottom, y)
        } else {
          byBar.set(bar, { bar, page, left: x, top: y, right: x, bottom: y })
        }
      }
    })
  }
  return [...byBar.values()].sort((a, b) => a.bar - b.bar)
}

/**
 * Grows a box around its notes so it covers the bar's staff, as fractions of the
 * page (0–1) for placing over the image at any size. The margins are rough sizes of
 * a staff on a typical page: a staff is about 4–6% of the page's width tall.
 */
export function boxOnPage(box: PageBox, width: number, height: number) {
  const padX = width * 0.02
  const minHeight = width * 0.07
  const middle = (box.top + box.bottom) / 2
  const half = Math.max(minHeight, box.bottom - box.top + width * 0.03) / 2
  const left = Math.max(0, box.left - padX)
  const right = Math.min(width, box.right + padX)
  const top = Math.max(0, middle - half)
  const bottom = Math.min(height, middle + half)
  return {
    left: left / width,
    top: top / height,
    width: (right - left) / width,
    height: (bottom - top) / height,
  }
}
