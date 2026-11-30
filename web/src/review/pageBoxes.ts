// Where each bar sits on the original photo or PDF page, from homr's note positions
// (the <!-- imgpos: x, y --> comment it writes in each note and rest).
//
// homr's positions are rough (about half land right on the note, most within a
// notehead), so a box is the area around a bar's notes, not its exact outline.
// That's enough to show "this bar" on the player's own page.
//
// homr writes no positions for a bar that is one full rest (or a multi-bar rest), so
// those are placed in the space between the bars around them on the same line.

import { measures, parts } from './scoreEdit'

const IMGPOS = /imgpos:\s*(-?[\d.]+),\s*(-?[\d.]+)/

export type PageBox = { bar: number; page: number; left: number; top: number; right: number; bottom: number }

// Where a bar is in the layout, and how many bars its rest covers (0: not a multi-bar rest)
type Spot = { page: number; line: number; restBars: number }

/** The boxes, in the page image's own pixels. A bar that can't be placed gets none. */
export function pageBoxes(doc: Document): PageBox[] {
  const byBar = new Map<number, PageBox>()
  const spots: Spot[] = [] // by bar, from the first part
  parts(doc).forEach((part, partIndex) => {
    let page = 0
    let line = 0
    measures(part).forEach((measure, index) => {
      const bar = index + 1
      // mergePages starts each later page with <print new-page="yes">; homr starts
      // each line with <print new-system="yes">
      const print = measure.getElementsByTagName('print')[0]
      if (index > 0 && print?.getAttribute('new-page') === 'yes') {
        page += 1
        line += 1
      } else if (index > 0 && print?.getAttribute('new-system') === 'yes') {
        line += 1
      }
      if (partIndex === 0) {
        const restBars = Number(measure.getElementsByTagName('multiple-rest')[0]?.textContent) || 0
        spots.push({ page, line, restBars })
      }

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
  })
  placeRestBars(byBar, spots)
  return [...byBar.values()].sort((a, b) => a.bar - b.bar)
}

/**
 * Places bars with no positions (full rests) between the bars around them on the
 * same line. At the end of a line the space reaches the right edge of the page's
 * music; at the start, the left edge. A multi-bar rest is one box, on its first bar,
 * like the one symbol on the page.
 */
function placeRestBars(byBar: Map<number, PageBox>, spots: Spot[]) {
  // The left and right edges of the music on each page
  const edges = new Map<number, { left: number; right: number }>()
  for (const box of byBar.values()) {
    const edge = edges.get(box.page)
    edges.set(box.page, {
      left: Math.min(edge?.left ?? Infinity, box.left),
      right: Math.max(edge?.right ?? -Infinity, box.right),
    })
  }

  let bar = 1
  while (bar <= spots.length) {
    if (byBar.has(bar)) {
      bar += 1
      continue
    }
    // A run of bars with no positions, all on one line
    const { page, line } = spots[bar - 1]
    let end = bar
    while (end < spots.length && !byBar.has(end + 1) && spots[end].line === line) end += 1
    const before = spots[bar - 2]?.line === line ? byBar.get(bar - 1) : undefined
    const after = spots[end]?.line === line ? byBar.get(end + 1) : undefined
    const edge = edges.get(page)

    if ((before || after) && edge) {
      const left = before ? before.right : edge.left
      const right = after ? after.left : edge.right
      const top = Math.min(before?.top ?? Infinity, after?.top ?? Infinity)
      const bottom = Math.max(before?.bottom ?? -Infinity, after?.bottom ?? -Infinity)
      // The rests the player sees: a multi-bar rest counts once
      const rests: number[] = []
      for (let b = bar; b <= end; b += Math.max(1, spots[b - 1].restBars)) rests.push(b)
      // Keep a little clear of the notes either side
      const inset = (right - left) * 0.1
      const step = (right - left - 2 * inset) / rests.length
      if (step > 0) {
        rests.forEach((b, i) => {
          const from = left + inset + i * step
          byBar.set(b, { bar: b, page, left: from, top, right: from + step, bottom })
        })
      }
    }
    bar = end + 1
  }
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
