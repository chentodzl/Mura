// Matching the notes OSMD draws to the notes in the MusicXML, so a tap on a drawn
// note edits the right <note>. OSMD doesn't say which <note> each drawing came from,
// so notes are matched by bar, staff, when they start, and pitch (low to high).
// Rests count as lower than any note, so a rest and a note starting together pair up.

import { children, measures, noteStaff, parts, type NoteRef } from './scoreEdit'

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export type ScoreNote = { ref: NoteRef; staff: string; onset: number; pitch: number }
export type DrawnNote<T> = { item: T; staff: string; onset: number; pitch: number }

/** The "pitch" given to rests, below every real note */
export const REST_PITCH = -1000

function text(parent: Element, name: string) {
  return children(parent, name)[0]?.textContent?.trim() ?? null
}

/** Whether a bar is one of a multi-bar rest's bars (drawn as one block, checked as one) */
function inMultiRest(all: Element[], bar: number): boolean {
  for (let index = bar - 1; index >= 0; index -= 1) {
    const count = Number(all[index].getElementsByTagName('multiple-rest')[0]?.textContent)
    if (count > 0) return bar - 1 < index + count
  }
  return false
}

/**
 * Every note and rest of a bar, with when it starts (in whole notes from the start of
 * the bar, like OSMD's timestamps) and its pitch as a semitone number. Rests in a
 * multi-bar rest are left out: the whole rest is checked as one item.
 */
export function scoreNotes(doc: Document, partIndex: number, bar: number): ScoreNote[] {
  const part = parts(doc)[partIndex]
  if (!part) return []
  const all = measures(part)
  // Divisions (ticks per quarter note) can be set in an earlier bar
  let divisions = 1
  for (const measure of all.slice(0, bar)) {
    for (const element of Array.from(measure.getElementsByTagName('divisions'))) {
      divisions = Number(element.textContent) || divisions
    }
  }
  const measure = all[bar - 1]
  if (!measure) return []

  const multiRest = inMultiRest(all, bar)
  const found: ScoreNote[] = []
  let time = 0
  let lastStart = 0
  let index = -1
  for (const element of Array.from(measure.children)) {
    const duration = Number(text(element, 'duration') ?? 0)
    if (element.tagName === 'backup') time -= duration
    else if (element.tagName === 'forward') time += duration
    if (element.tagName !== 'note') continue
    index += 1
    const isChord = children(element, 'chord').length > 0
    const isGrace = children(element, 'grace').length > 0
    const start = isChord ? lastStart : time
    if (!isChord) lastStart = time
    if (!isChord && !isGrace) time += duration
    const pitch = children(element, 'pitch')[0]
    const rest = children(element, 'rest')[0]
    if (isGrace || (!pitch && !rest) || (rest && multiRest)) continue
    found.push({
      ref: { part: partIndex, bar, index },
      staff: noteStaff(element),
      onset: start / (divisions * 4),
      pitch: pitch
        ? (Number(text(pitch, 'octave') ?? 4) + 1) * 12 +
          (STEP_SEMITONES[text(pitch, 'step') ?? 'C'] ?? 0) +
          Number(text(pitch, 'alter') ?? 0)
        : REST_PITCH,
    })
  }
  return found
}

/**
 * Pairs drawn notes with score notes that start at the same time on the same staff,
 * lowest pitch with lowest pitch. (OSMD's pitch numbers count from a different octave,
 * so only their order is compared.) Notes with no partner are left out.
 */
export function pairNotes<T>(score: ScoreNote[], drawn: DrawnNote<T>[]): Map<T, NoteRef> {
  const groupKey = (staff: string, onset: number) => `${staff}@${Math.round(onset * 1e6)}`
  const groups = new Map<string, { score: ScoreNote[]; drawn: DrawnNote<T>[] }>()
  const group = (key: string) => {
    if (!groups.has(key)) groups.set(key, { score: [], drawn: [] })
    return groups.get(key)!
  }
  for (const note of score) group(groupKey(note.staff, note.onset)).score.push(note)
  for (const note of drawn) group(groupKey(note.staff, note.onset)).drawn.push(note)

  const pairs = new Map<T, NoteRef>()
  for (const { score: notes, drawn: drawings } of groups.values()) {
    if (notes.length !== drawings.length) continue // can't tell them apart safely
    const low = [...notes].sort((a, b) => a.pitch - b.pitch)
    const drawnLow = [...drawings].sort((a, b) => a.pitch - b.pitch)
    drawnLow.forEach((drawing, i) => pairs.set(drawing.item, low[i].ref))
  }
  return pairs
}
