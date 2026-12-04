// What the player should play: every note of the sheet with when it starts and how
// long it lasts, so a take can be compared with it (see logs/feedback.md).
//
// Times are in metronome beats (the click the player hears), counted from the moment
// the music starts after the count-in. A pickup bar (anacrusis) comes before that
// moment, so its notes have negative times: they're played over the last count-in clicks.

import { children, measures, noteStaff, parts } from '../review/scoreEdit'

export type ExpectedNote = {
  bar: number // from 1, as on the review screen
  start: number // in beats; negative in a pickup bar
  length: number // in beats
  pitch: number // the written note as a MIDI number (middle C = 60)
}

export type ExpectedBar = {
  bar: number
  start: number // in beats
  length: number // in beats
}

export type ExpectedMusic = {
  bars: ExpectedBar[]
  notes: ExpectedNote[]
  // The note one click lasts (4 = quarter note, 8 = eighth note), from the first time
  // signature, the same as the metronome (6/8 clicks eighth notes)
  beatType: number
}

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

// Small rounding room for times, in quarter notes (triplets aren't exact in decimals)
const SAME_TIME = 1e-6

function childText(parent: Element, name: string): string | null {
  return children(parent, name)[0]?.textContent?.trim() ?? null
}

/** A note's written pitch as a MIDI number (C4 = 60), or null for a rest. */
export function writtenPitch(note: Element): number | null {
  const pitch = children(note, 'pitch')[0]
  if (!pitch) return null
  const step = STEP_SEMITONES[childText(pitch, 'step') ?? '']
  const octave = Number(childText(pitch, 'octave'))
  if (step === undefined || !Number.isFinite(octave)) return null
  const alter = Number(childText(pitch, 'alter') ?? 0) || 0
  return (octave + 1) * 12 + step + alter
}

/** When a beat happens, in seconds on the take's clock. */
export function secondsAt(beat: number, tempo: number, musicStart = 0): number {
  return musicStart + (beat * 60) / tempo
}

type RawNote = { bar: number; start: number; length: number; pitch: number; tiedFromBefore: boolean }

/**
 * The notes of the first part's top staff, as one line of notes (a saxophone plays
 * one note at a time):
 * - Each bar lasts as long as its time signature says, even when the scan got its
 *   rhythm wrong, so one bad bar can't push every later note out of place. A bar
 *   whose notes add up to too much has them squeezed in to fit.
 * - A short first bar is a pickup.
 * - Tied notes become one long note; notes starting together (a chord) keep the top
 *   one; a note still sounding when the next starts is cut short.
 * - Rests, grace notes and cue notes (someone else's part, printed small) aren't played.
 * - Repeats aren't followed yet: the music is read straight through.
 */
export function expectedMusic(doc: Document): ExpectedMusic {
  const part = parts(doc)[0]
  const bars = part ? measures(part) : []
  let divisions = 1
  let beats = 4
  let beatType = 4
  let firstBeatType: number | null = null

  const raw: RawNote[] = []
  const barList: ExpectedBar[] = [] // in quarter notes until the end
  let barStart = 0

  bars.forEach((measure, index) => {
    const bar = index + 1
    let cursor = 0 // quarter notes from the start of the bar
    let lastStart = 0
    let filled = 0 // the furthest point the bar's notes reach
    const notes: RawNote[] = []

    for (const element of Array.from(measure.children)) {
      if (element.tagName === 'attributes') {
        const newDivisions = Number(childText(element, 'divisions'))
        if (newDivisions > 0) divisions = newDivisions
        const time = children(element, 'time')[0]
        if (time && Number(childText(time, 'beats')) > 0) {
          beats = Number(childText(time, 'beats'))
          beatType = Number(childText(time, 'beat-type')) || 4
          firstBeatType ??= beatType
        }
      } else if (element.tagName === 'backup' || element.tagName === 'forward') {
        const step = (Number(childText(element, 'duration')) || 0) / divisions
        cursor = Math.max(0, cursor + (element.tagName === 'backup' ? -step : step))
        filled = Math.max(filled, cursor)
      } else if (element.tagName === 'note') {
        if (children(element, 'grace').length > 0) continue // no time of its own
        const length = (Number(childText(element, 'duration')) || 0) / divisions
        const inChord = children(element, 'chord').length > 0
        const start = inChord ? lastStart : cursor
        if (!inChord) {
          lastStart = cursor
          cursor += length
          filled = Math.max(filled, cursor)
        }
        const pitch = writtenPitch(element)
        const played = pitch !== null && children(element, 'cue').length === 0
        if (!played || noteStaff(element) !== '1' || length <= 0) continue
        const tiedFromBefore = children(element, 'tie').some((tie) => tie.getAttribute('type') === 'stop')
        notes.push({ bar, start, length, pitch, tiedFromBefore })
      }
    }

    const full = (beats * 4) / beatType
    const isPickup = index === 0 && filled > 0 && filled < full - SAME_TIME
    const length = isPickup ? filled : full
    // Notes that add up to more than the bar: squeezed in, keeping their order
    const squeeze = filled > full + SAME_TIME ? full / filled : 1
    if (isPickup) barStart = -length
    for (const note of notes) {
      raw.push({ ...note, start: barStart + note.start * squeeze, length: note.length * squeeze })
    }
    barList.push({ bar, start: barStart, length })
    barStart += length
  })

  // Quarter notes → metronome beats
  const unit = firstBeatType ?? 4
  const toBeats = (quarters: number) => (quarters * unit) / 4
  return {
    bars: barList.map((bar) => ({ ...bar, start: toBeats(bar.start), length: toBeats(bar.length) })),
    notes: oneAtATime(raw).map((note) => ({
      bar: note.bar,
      start: toBeats(note.start),
      length: toBeats(note.length),
      pitch: note.pitch,
    })),
    beatType: unit,
  }
}

/** Turns overlapping notes into a single line, the way a saxophone would play them. */
function oneAtATime(notes: RawNote[]): RawNote[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start || b.pitch - a.pitch)
  const line: RawNote[] = []
  for (const note of sorted) {
    const previous = line[line.length - 1]
    if (previous && Math.abs(note.start - previous.start) < SAME_TIME) continue // chord: top note only
    const previousEnd = previous ? previous.start + previous.length : -Infinity
    if (
      previous &&
      note.tiedFromBefore &&
      note.pitch === previous.pitch &&
      Math.abs(note.start - previousEnd) < SAME_TIME
    ) {
      previous.length += note.length // tied: one long note
      continue
    }
    if (previous && previousEnd > note.start) previous.length = note.start - previous.start
    line.push({ ...note })
  }
  return line
}
