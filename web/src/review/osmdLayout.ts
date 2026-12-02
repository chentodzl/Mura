// Reads where OSMD drew each bar and note, so the review screen can highlight bars
// and let a tap on a note edit it. Uses OSMD's own drawing groups (getSVGGElement).

import { REST_PITCH, pairNotes, scoreNotes, type DrawnNote } from './noteMatch'
import type { NoteRef } from './scoreEdit'

export type Box = { left: number; top: number; width: number; height: number }
export type SheetLayout = { bars: Map<number, Box>; notes: Map<string, Box> }

// Just the parts of OSMD's drawing this needs (OSMD's own types are deep and loose)
type Drawn = { getSVGGElement?: () => Element | null | undefined }
type OsmdStaff = { ParentInstrument: { Staves: unknown[] } }
type OsmdNote = Drawn & {
  sourceNote: {
    isRest: () => boolean
    halfTone: number
    ParentVoiceEntry: { Timestamp: { RealValue: number } }
  }
}
type OsmdMeasure = Drawn & {
  parentSourceMeasure: { measureListIndex: number }
  ParentStaff: OsmdStaff
  staffEntries: { graphicalVoiceEntries: { notes: OsmdNote[] }[] }[]
}
export type OsmdLike = {
  GraphicSheet?: { MeasureList: (OsmdMeasure | undefined)[][] }
  Sheet?: { Instruments: unknown[] }
}

export const noteKey = (ref: NoteRef) => `${ref.part}:${ref.bar}:${ref.index}`

export function parseNoteKey(key: string): NoteRef {
  const [part, bar, index] = key.split(':').map(Number)
  return { part, bar, index }
}

function relative(element: Element, origin: DOMRect): Box {
  const rect = element.getBoundingClientRect()
  return { left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height }
}

function union(a: Box, b: Box): Box {
  const left = Math.min(a.left, b.left)
  const top = Math.min(a.top, b.top)
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  }
}

/**
 * Finds each bar's area (all its staves together) and each matched note's area,
 * relative to `origin`. Also marks each matched note's drawing with data-note,
 * so a tap on it can be told apart from a tap on its bar.
 */
export function readLayout(osmd: OsmdLike, doc: Document, origin: Element): SheetLayout {
  const bars = new Map<number, Box>()
  const notes = new Map<string, Box>()
  const originRect = origin.getBoundingClientRect()
  const instruments = osmd.Sheet?.Instruments ?? []

  for (const row of osmd.GraphicSheet?.MeasureList ?? []) {
    for (const measure of row) {
      const group = measure?.getSVGGElement?.()
      if (!measure || !group) continue
      const bar = measure.parentSourceMeasure.measureListIndex + 1
      const box = relative(group, originRect)
      bars.set(bar, bars.has(bar) ? union(bars.get(bar)!, box) : box)

      const instrument = measure.ParentStaff.ParentInstrument
      const part = instruments.indexOf(instrument)
      const staff = String(instrument.Staves.indexOf(measure.ParentStaff) + 1)
      const drawn: DrawnNote<OsmdNote>[] = []
      for (const entry of measure.staffEntries) {
        for (const voice of entry.graphicalVoiceEntries) {
          for (const note of voice.notes) {
            const rest = note.sourceNote.isRest()
            drawn.push({
              item: note,
              staff,
              onset: note.sourceNote.ParentVoiceEntry.Timestamp.RealValue,
              pitch: rest ? REST_PITCH : note.sourceNote.halfTone,
            })
          }
        }
      }
      // A chord's notes share one drawing group (with the stem): give each note its own
      // notehead, lowest note to lowest head, when the counts match
      const byGroup = new Map<Element, { ref: NoteRef; pitch: number }[]>()
      for (const [note, ref] of pairNotes(scoreNotes(doc, Math.max(0, part), bar), drawn)) {
        const element = note.getSVGGElement?.()
        if (!element) continue
        if (!byGroup.has(element)) byGroup.set(element, [])
        byGroup.get(element)!.push({ ref, pitch: note.sourceNote.halfTone })
      }
      for (const [group, members] of byGroup) {
        const heads = Array.from(group.querySelectorAll('.vf-notehead')).sort(
          (a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top,
        )
        const sorted = [...members].sort((a, b) => a.pitch - b.pitch)
        sorted.forEach(({ ref }, i) => {
          const target = heads.length === sorted.length ? heads[i] : group
          target.setAttribute('data-note', noteKey(ref))
          notes.set(noteKey(ref), relative(target, originRect))
        })
      }
    }
  }
  return { bars, notes }
}

/** The bar under a point, if any. */
export function barAt(layout: SheetLayout, x: number, y: number): number | null {
  for (const [bar, box] of layout.bars) {
    if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) return bar
  }
  return null
}
