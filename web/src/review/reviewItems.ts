// The things the review screen asks the player to look at, in the order of the music.

import { checkScore, unusualClefRuns, type Clef } from '../scan/scoreXml'
import type { BarChecks, Level } from './barChecks'

export type ReviewItem =
  | { kind: 'rhythm'; id: string; bars: number[] }
  | { kind: 'clef'; id: string; bars: number[]; part: number; staff: string; found: Clef; usual: Clef }
  | { kind: 'multi-rest'; id: string; bars: number[]; count: number }

function restCounts(xml: string): Map<number, number> {
  const counts = new Map<number, number>()
  const part = new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('part')[0]
  if (!part) return counts
  Array.from(part.children)
    .filter((child) => child.tagName === 'measure')
    .forEach((measure, index) => {
      const count = Number(measure.getElementsByTagName('multiple-rest')[0]?.textContent)
      if (count > 0) counts.set(index + 1, count)
    })
  return counts
}

export function buildItems(xml: string): ReviewItem[] {
  const items: ReviewItem[] = []
  for (const { bar, reasons } of checkScore(xml).unsure) {
    if (reasons.includes('rhythm')) items.push({ kind: 'rhythm', id: `rhythm-${bar}`, bars: [bar] })
  }
  for (const run of unusualClefRuns(xml)) {
    items.push({ kind: 'clef', id: `clef-${run.part}-${run.staff}-${run.bars[0]}`, ...run })
  }
  for (const [bar, count] of restCounts(xml)) {
    items.push({ kind: 'multi-rest', id: `rest-${bar}`, bars: [bar], count })
  }
  return items.sort((a, b) => a.bars[0] - b.bars[0] || a.kind.localeCompare(b.kind))
}

/** Murora's own starting settings: bars whose rhythm looks wrong are checked for pitch and tempo. */
export function startingChecks(items: ReviewItem[]): BarChecks {
  const bars = new Map<number, Level>()
  for (const item of items) if (item.kind === 'rhythm') bars.set(item.bars[0], 'pitch-and-tempo')
  return { piece: 'everything', bars }
}

/** Moves items' bar numbers along after bars were added or removed after `fromBar`. */
export function shiftItems(items: ReviewItem[], fromBar: number, change: number): ReviewItem[] {
  if (change === 0) return items
  return items.map((item) => ({
    ...item,
    bars: item.bars.map((bar) => (bar > fromBar ? bar + change : bar)),
  }))
}

/** "Bar 2" / "Bars 5–7" */
export function barsLabel(bars: number[]): string {
  if (bars.length === 1) return `Bar ${bars[0]}`
  return `Bars ${bars[0]}–${bars[bars.length - 1]}`
}

const CLEF_NAMES: Record<string, string> = { G2: 'treble clef', F4: 'bass clef', C3: 'alto clef', C4: 'tenor clef' }

export function clefName(clef: Clef): string {
  return CLEF_NAMES[`${clef.sign}${clef.line}`] ?? `${clef.sign} clef`
}
