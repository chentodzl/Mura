// Murora's own fixes for homr's most common misreading: a note read with one beam too
// many (a 16th as a 32nd, an 8th as a 16th). They're tried only on bars whose notes
// don't add up, and kept only when the whole bar then adds up exactly, so a lucky
// coincidence can't sneak in. Two rules, tried in turn:
//   1. Every 32nd in the bar becomes a 16th.
//   2. A beamed group normally lasts one beat. A group lasting only half a beat (in
//      2/4, 3/4, 4/4…) loses a beam on every note: 16ths become 8ths, 32nds 16ths.
// Each fix remembers its notes' lengths, so it can be undone.

import { checkScore, voiceTotals } from '../scan/scoreXml'
import { children, measures, parts, serializeScore, setLength, timeAt, type Length } from './scoreEdit'

type FixedNote = {
  part: number
  index: number
  dotted: boolean
  from?: Length // as first read (fixes saved before rule 2 were all 32nd -> 16th)
  to?: Length
}

export type AutoFix = { bar: number; notes: FixedNote[]; undone: boolean }

const ONE_BEAM_FEWER: Partial<Record<Length, Length>> = { '32nd': '16th', '16th': 'eighth' }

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

const typeOf = (note: Element) => children(note, 'type')[0]?.textContent?.trim()
const isMain = (note: Element) => !children(note, 'chord').length && !children(note, 'grace').length
const changed = (partIndex: number, index: number, note: Element, from: Length): FixedNote => ({
  part: partIndex,
  index,
  dotted: children(note, 'dot').length === 1,
  from,
  to: ONE_BEAM_FEWER[from],
})

/** Rule 1: the bar's 32nd notes and rests (a chord's first note stands for the chord). */
function thirtySeconds(doc: Document, bar: number): FixedNote[] {
  const found: FixedNote[] = []
  parts(doc).forEach((part, partIndex) => {
    const measure = measures(part)[bar - 1]
    if (!measure) return
    children(measure, 'note').forEach((note, index) => {
      if (isMain(note) && typeOf(note) === '32nd') found.push(changed(partIndex, index, note, '32nd'))
    })
  })
  return found
}

/** Rule 2: the notes of every beamed group that lasts half a beat, in quarter-note time. */
function halfBeatGroups(doc: Document, bar: number): FixedNote[] {
  const found: FixedNote[] = []
  parts(doc).forEach((part, partIndex) => {
    const measure = measures(part)[bar - 1]
    if (!measure) return
    const { divisions, beatType } = timeAt(part, bar - 1)
    if (beatType !== 4) return // in 6/8 a beat is three 8ths: "half a beat" means something else
    const notes = children(measure, 'note')
    const byVoice = new Map<string, Element[]>()
    for (const note of notes.filter(isMain)) {
      const voice = `${children(note, 'staff')[0]?.textContent ?? '1'}/${children(note, 'voice')[0]?.textContent ?? '1'}`
      byVoice.set(voice, [...(byVoice.get(voice) ?? []), note])
    }
    for (const voiceNotes of byVoice.values()) {
      let group: Element[] = []
      for (const note of voiceNotes) {
        const beam = children(note, 'beam').find((b) => (b.getAttribute('number') ?? '1') === '1')?.textContent?.trim()
        if (beam === 'begin') group = [note]
        else if (beam === 'continue' && group.length) group.push(note)
        else if (beam === 'end' && group.length) {
          group.push(note)
          const length = group.reduce((sum, n) => sum + Number(children(n, 'duration')[0]?.textContent ?? 0), 0)
          const shorter = group.every((n) => ONE_BEAM_FEWER[typeOf(n) as Length])
          if (shorter && Math.abs(length * 2 - divisions) < 1e-9) {
            for (const n of group) found.push(changed(partIndex, notes.indexOf(n), n, typeOf(n) as Length))
          }
          group = []
        } else group = []
      }
    }
  })
  return found
}

function apply(doc: Document, bar: number, notes: FixedNote[], undone: boolean) {
  for (const note of notes) {
    const length = undone ? (note.from ?? '32nd') : (note.to ?? '16th')
    setLength(doc, { part: note.part, bar, index: note.index }, length, note.dotted)
  }
}

/** Fixes every bar it safely can, in the document it's given. Returns what it changed. */
export function fixSixteenths(doc: Document): AutoFix[] {
  const fixes: AutoFix[] = []
  const offBars = checkScore(serializeScore(doc))
    .unsure.filter(({ reasons }) => reasons.includes('rhythm'))
    .map(({ bar }) => bar)
  for (const bar of offBars) {
    for (const rule of [thirtySeconds, halfBeatGroups]) {
      const notes = rule(doc, bar)
      if (notes.length === 0) continue
      const trial = doc.cloneNode(true) as Document
      apply(trial, bar, notes, false)
      if (!barAddsUp(trial, bar)) continue
      apply(doc, bar, notes, false)
      fixes.push({ bar, notes, undone: false })
      break
    }
  }
  return fixes
}

/** Puts the bar back to how it was first read, or makes the fix again. */
export function setFixUndone(doc: Document, fix: AutoFix, undone: boolean) {
  apply(doc, fix.bar, fix.notes, undone)
}

const NAMES: Partial<Record<Length, string>> = { '32nd': '32nd', '16th': '16th', eighth: '8th' }

/** "Murora changed these 16ths to 8ths so the bar adds up." */
export function fixText(fix: AutoFix): string {
  const kinds = new Set(fix.notes.map((note) => `${note.from ?? '32nd'}>${note.to ?? '16th'}`))
  if (kinds.size > 1) return 'Murora took a beam off these notes so the bar adds up.'
  const from = NAMES[fix.notes[0]?.from ?? '32nd']
  const to = NAMES[fix.notes[0]?.to ?? '16th']
  if (fix.notes.length === 1) return `Murora changed this ${from} to ${to === '8th' ? 'an' : 'a'} ${to} so the bar adds up.`
  return `Murora changed these ${from}s to ${to}s so the bar adds up.`
}
