// Murora's own fix for homr's most common misreading: 16ths read as 32nds (one beam
// too many). It's tried only on bars whose notes don't add up, and kept only when
// changing every 32nd in the bar to a 16th makes the whole bar add up exactly, so a
// lucky coincidence can't sneak in. Each fix remembers its notes, so it can be undone.

import { checkScore, voiceTotals } from '../scan/scoreXml'
import { children, measures, parts, serializeScore, setLength, timeAt } from './scoreEdit'

export type AutoFix = {
  bar: number
  notes: { part: number; index: number; dotted: boolean }[] // the notes and rests changed
  undone: boolean
}

/** Whether every voice in every part fills the bar exactly (empty voices aside). */
export function barAddsUp(doc: Document, bar: number): boolean {
  for (const part of parts(doc)) {
    const measure = measures(part)[bar - 1]
    if (!measure) continue
    const { divisions, beats, beatType } = timeAt(part, bar - 1)
    const expected = (divisions * 4 * beats) / beatType
    for (const total of voiceTotals(measure).values()) {
      if (total !== 0 && Math.abs(total - expected) > 1e-9) return false
    }
  }
  return true
}

/** The bar's 32nd notes and rests (a chord's first note stands for the chord). */
function thirtySeconds(doc: Document, bar: number): AutoFix['notes'] {
  const found: AutoFix['notes'] = []
  parts(doc).forEach((part, partIndex) => {
    const measure = measures(part)[bar - 1]
    if (!measure) return
    children(measure, 'note').forEach((note, index) => {
      if (children(note, 'chord').length || children(note, 'grace').length) return
      if (children(note, 'type')[0]?.textContent?.trim() !== '32nd') return
      found.push({ part: partIndex, index, dotted: children(note, 'dot').length === 1 })
    })
  })
  return found
}

function apply(doc: Document, fix: Pick<AutoFix, 'bar' | 'notes'>, length: '16th' | '32nd') {
  for (const note of fix.notes) setLength(doc, { part: note.part, bar: fix.bar, index: note.index }, length, note.dotted)
}

/** Fixes every bar it safely can, in the document it's given. Returns what it changed. */
export function fixSixteenths(doc: Document): AutoFix[] {
  const fixes: AutoFix[] = []
  const offBars = checkScore(serializeScore(doc))
    .unsure.filter(({ reasons }) => reasons.includes('rhythm'))
    .map(({ bar }) => bar)
  for (const bar of offBars) {
    const notes = thirtySeconds(doc, bar)
    if (notes.length === 0) continue
    const trial = doc.cloneNode(true) as Document
    apply(trial, { bar, notes }, '16th')
    if (!barAddsUp(trial, bar)) continue
    apply(doc, { bar, notes }, '16th')
    fixes.push({ bar, notes, undone: false })
  }
  return fixes
}

/** Puts the bar back to how it was first read (the 32nds), or makes the fix again. */
export function setFixUndone(doc: Document, fix: AutoFix, undone: boolean) {
  apply(doc, fix, undone ? '32nd' : '16th')
}
