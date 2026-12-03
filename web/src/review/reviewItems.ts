// The things the review screen asks the player to look at, in the order of the music.

import { checkScore, unusualClefRuns, type Clef } from '../scan/scoreXml'
import type { BarChecks, Level } from './barChecks'
import type { Length } from './scoreEdit'

export type ReviewItem =
  | { kind: 'rhythm'; id: string; bars: number[] }
  | { kind: 'clef'; id: string; bars: number[]; part: number; staff: string; found: Clef; usual: Clef }
  | { kind: 'multi-rest'; id: string; bars: number[]; count: number }
  | { kind: 'fixed'; id: string; bars: number[] } // a bar Murora fixed itself (16ths read as 32nds)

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

export function buildItems(xml: string, fixedBars: number[] = []): ReviewItem[] {
  const items: ReviewItem[] = fixedBars.map((bar) => ({ kind: 'fixed', id: `fixed-${bar}`, bars: [bar] }))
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

/**
 * Murora's own starting settings: bars whose rhythm looks wrong are checked for pitch
 * only (with the rhythm wrong, the tempo Murora would check against is wrong too).
 */
export function startingChecks(items: ReviewItem[]): BarChecks {
  const bars = new Map<number, Level>()
  for (const item of items) if (item.kind === 'rhythm') bars.set(item.bars[0], 'pitch-only')
  return { piece: 'everything', bars }
}

/**
 * The review's groups: quick checks that matter most (clefs, long rests), rhythm, and
 * the bars Murora fixed itself
 */
export type ReviewScope = 'important' | 'rhythm' | 'fixed'

export function inScope(item: ReviewItem, scope: ReviewScope | undefined): boolean {
  if (scope === 'rhythm') return item.kind === 'rhythm'
  if (scope === 'important') return item.kind === 'clef' || item.kind === 'multi-rest'
  if (scope === 'fixed') return item.kind === 'fixed'
  return true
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

export const LENGTH_NAMES: Record<Length, string> = {
  '32nd': 'Thirty-second note',
  '16th': 'Sixteenth note',
  eighth: 'Eighth note',
  quarter: 'Quarter note',
  half: 'Half note',
  whole: 'Whole note',
}

export const REST_NAMES: Record<Length, string> = {
  '32nd': 'Thirty-second rest',
  '16th': 'Sixteenth rest',
  eighth: 'Eighth rest',
  quarter: 'Quarter rest',
  half: 'Half rest',
  whole: 'Whole rest (the whole bar)',
}

const FRACTIONS: Record<string, string> = { '1/2': '½', '1/4': '¼', '3/4': '¾', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' }

/** Beats as a musician says them: 2, 1⅞, ¾, 2 3/16 */
export function beatsLabel(beats: number): string {
  const sixteenths = Math.round(beats * 16)
  const whole = Math.floor(sixteenths / 16)
  let top = sixteenths % 16
  let bottom = 16
  while (top > 0 && top % 2 === 0) {
    top /= 2
    bottom /= 2
  }
  if (top === 0) return String(whole)
  const fraction = FRACTIONS[`${top}/${bottom}`] ?? `${top}/${bottom}`
  if (whole === 0) return fraction
  return fraction.includes('/') ? `${whole} ${fraction}` : `${whole}${fraction}`
}

const CLEF_NAMES: Record<string, string> = { G2: 'treble clef', F4: 'bass clef', C3: 'alto clef', C4: 'tenor clef' }

export function clefName(clef: Clef): string {
  return CLEF_NAMES[`${clef.sign}${clef.line}`] ?? `${clef.sign} clef`
}
