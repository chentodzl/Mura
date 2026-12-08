// What the player played: a take turned into notes, each with when it started, when
// it ended and its pitch. Done after Stop, on the whole take at once, so it can look
// both ways in time (see logs/feedback.md).
//
// How a note is found, step by step:
// 1. The clicks are filtered out (the same filters as live listening).
// 2. Every 5 ms: how loud the sound is, and its pitch if it's clear.
// 3. The room's own noise is measured during the get-ready pause. Anything clearly
//    louder than the room is sound; quieter is silence. Measuring the room each time,
//    instead of using a fixed level, works for any room, mic and distance.
// 4. Sound is cut into notes where:
//    - it goes silent (staccato, breaths),
//    - the loudness dips quickly and comes back (the tongue, between repeated notes),
//    - the pitch moves to a new note and stays there (slurs).
// How a note was started (slurred, tongued, accented) isn't judged.

import { pitchFilter } from '../pitch/clickFilter'
import { DEFAULT_INSTRUMENT, INSTRUMENTS, type Instrument } from '../pitch/instruments'
import { writtenNumber } from '../pitch/notes'
import { createDetector, MIN_CLARITY } from '../pitch/pitchReader'
import { PITCH_SLICE_LENGTH, type Recording } from '../recording/recorder'

export type PlayedNote = {
  // Audio-clock seconds, the same clock as the clicks. As the mic heard it: the mic's
  // delay (see micDelay.ts) still needs taking off before comparing with the beat.
  start: number
  end: number
  pitch: number // the written note (an alto sounds 9 semitones lower, a tenor 14), as a MIDI number
  cents: number // how far off that note on average: + is sharp, - is flat
}

export type Listened = {
  notes: PlayedNote[]
  roomDb: number // how loud the room was without the player (0 dB is as loud as the mic goes)
}

// The numbers to tune with real recordings. Starting points, from fake takes.
export const TUNING = {
  stepSeconds: 0.005, // a reading every 5 ms
  loudnessWindowSeconds: 0.01, // loudness over 10 ms: short enough to see a tongue's dip
  soundAboveRoomDb: 12, // this much louder than the room counts as sound
  quietestRoomDb: -80, // a silent mic still counts as this loud, so hiss can't become a note
  dipDb: 6, // a drop and rise this big between two notes is the tongue
  longestDipSeconds: 0.12, // slower than this, a dip is a fade (playing softer), not a tongue
  newNoteSemitones: 0.5, // the pitch must move this far for a new note (vibrato moves less)
  newNoteReadings: 3, // ...and stay there 15 ms, so one stray reading can't split a note
  longestUnclearSeconds: 0.06, // no clear pitch for longer than this ends the note
  shortestNoteSeconds: 0.04, // shorter is a squeak or a slip, not a note
  roomMeasureSkipSeconds: 0.25, // the mic's first moment isn't the room yet
  // Octave slips that get past the pitch reader (see joinOctaveSlips):
  octaveBlipSeconds: 0.07, // shorter than this, an octave off the note it runs into, is that note
  octaveFlickerSeconds: 0.2, // shorter than this, an octave off the same note on both sides, is that note
}

// Notes closer than this count as running straight into each other (no tongue or gap)
const JOINED_SECONDS = 0.015

// The share of quietest readings used for the room when there's no get-ready pause
const ROOM_PERCENTILE = 0.1
// Readings near the edges of a pause aren't used for the room (a breath, the first click)
const ROOM_EDGE_SECONDS = 0.05

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Loudness in dB at each reading, from the sound's average power around it. */
function loudnessAt(sound: Float32Array, step: number, window: number, count: number): Float64Array {
  // Running total of squares, so each window's power is one subtraction
  const totals = new Float64Array(sound.length + 1)
  for (let i = 0; i < sound.length; i++) totals[i + 1] = totals[i] + sound[i] * sound[i]
  const half = window >> 1
  const loudness = new Float64Array(count)
  for (let reading = 0; reading < count; reading++) {
    const from = Math.max(0, reading * step - half)
    const to = Math.min(sound.length, reading * step + half)
    const power = to > from ? (totals[to] - totals[from]) / (to - from) : 0
    loudness[reading] = Math.max(-120, 10 * Math.log10(power || 1e-12))
  }
  return loudness
}

/**
 * How loud the room is: the middle of the readings in the get-ready pause (before the
 * first click), or, with no pause, the quietest tenth of the take.
 */
function roomLevel(loudness: Float64Array, timeOf: (reading: number) => number, quietUntil?: number) {
  const all = Array.from(loudness)
  const first = timeOf(0) + TUNING.roomMeasureSkipSeconds
  const pause = quietUntil === undefined
    ? []
    : all.filter((_, i) => timeOf(i) >= first && timeOf(i) <= quietUntil - ROOM_EDGE_SECONDS)
  const room =
    pause.length * TUNING.stepSeconds >= 0.1
      ? median(pause)
      : [...all].sort((a, b) => a - b)[Math.floor(all.length * ROOM_PERCENTILE)] ?? -120
  return Math.max(room, TUNING.quietestRoomDb)
}

/** Where the loudness dips quickly and comes back inside [from, to): the tongue. */
function tongueCuts(loudness: Float64Array, from: number, to: number): number[] {
  const longest = Math.round(TUNING.longestDipSeconds / TUNING.stepSeconds)
  const cuts: number[] = []
  let peak = loudness[from]
  let dipStart = -1
  let valley = -1
  for (let i = from + 1; i < to; i++) {
    const level = loudness[i]
    if (dipStart < 0) {
      if (level > peak) peak = level
      else if (level < peak - TUNING.dipDb) [dipStart, valley] = [i, i]
      continue
    }
    if (level < loudness[valley]) valley = i
    if (level >= loudness[valley] + TUNING.dipDb) {
      cuts.push(valley)
      ;[dipStart, peak] = [-1, level]
    } else if (i - dipStart > longest) {
      ;[dipStart, peak] = [-1, level] // a slow fade, not a tongue
    }
  }
  return cuts
}

type Building = { start: number; end: number; pitches: number[]; lastClear: number }

/** The notes in one stretch of sound with no tongue or silence in it: split where the pitch moves. */
function notesByPitch(pitchOf: (reading: number) => number | null, from: number, to: number): Building[] {
  const unclearLimit = Math.round(TUNING.longestUnclearSeconds / TUNING.stepSeconds)
  const notes: Building[] = []
  let current: Building | null = null
  let candidate: Building | null = null
  const finish = (note: Building, end: number) => {
    note.end = Math.min(end, note.lastClear + 1 + unclearLimit)
    notes.push(note)
  }

  for (let i = from; i < to; i++) {
    const pitch = pitchOf(i)
    if (pitch === null) continue
    const fresh = (start: number): Building => ({ start, end: start, pitches: [pitch], lastClear: i })
    if (!current || i - current.lastClear > unclearLimit + 1) {
      // The first note starts with the sound, unless the start wasn't clear for long
      if (current) finish(current, i)
      current = fresh(current || i - from > unclearLimit ? i : from)
      candidate = null
      continue
    }
    if (Math.abs(pitch - median(current.pitches.slice(-7))) <= TUNING.newNoteSemitones) {
      current.pitches.push(pitch)
      current.lastClear = i
      candidate = null
      continue
    }
    // A different pitch: a new note only once it has lasted a few readings
    if (candidate && Math.abs(pitch - median(candidate.pitches)) <= TUNING.newNoteSemitones) {
      candidate.pitches.push(pitch)
      candidate.lastClear = i
    } else {
      candidate = fresh(i)
    }
    if (candidate.pitches.length >= TUNING.newNoteReadings) {
      finish(current, candidate.start)
      current = candidate
      candidate = null
    }
  }
  if (current) finish(current, to)
  return notes
}

export type ListenOptions = {
  // When the get-ready pause ended (the first click), on the audio clock, to measure
  // the room. Without it, the quietest moments of the take are used.
  quietUntil?: number
  instrument?: Instrument // alto if not given
}

function isOctaveApart(a: PlayedNote, b: PlayedNote) {
  return Math.abs(a.pitch - b.pitch) === 12
}

function joined(first: PlayedNote, second: PlayedNote) {
  return second.start - first.end <= JOINED_SECONDS
}

/**
 * Joins octave slips back into the note they belong to. A low note sometimes reads an
 * octave too high for a moment, and a note's very start can read an octave off before
 * it settles. Both run straight into the real note, with no tongue or gap, and are
 * short, which real octave leaps rarely are:
 * - a note an octave off the same note on both sides (F4, F5, F4) becomes one F4
 * - a very short note an octave off the note it runs into or out of joins that note
 */
export function joinOctaveSlips(found: PlayedNote[]): PlayedNote[] {
  const notes = [...found] // a slip at a note's start moves that note's start, here only
  const out: PlayedNote[] = []
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i]
    const before = out[out.length - 1]
    const after = notes[i + 1]
    const length = note.end - note.start
    const joinedBefore = before && joined(before, note) && isOctaveApart(before, note)
    const joinedAfter = after && joined(note, after) && isOctaveApart(note, after)
    if (joinedBefore && joinedAfter && before.pitch === after.pitch && length < TUNING.octaveFlickerSeconds) {
      out[out.length - 1] = { ...before, end: after.end }
      i++ // the note after is part of it too
    } else if (joinedBefore && length < TUNING.octaveBlipSeconds) {
      out[out.length - 1] = { ...before, end: note.end }
    } else if (joinedAfter && length < TUNING.octaveBlipSeconds) {
      notes[i + 1] = { ...after, start: note.start }
    } else {
      out.push(note)
    }
  }
  return out
}

/** Finds the notes in a take. */
export function findPlayedNotes(
  recording: Recording,
  { quietUntil, instrument = DEFAULT_INSTRUMENT }: ListenOptions = {},
): Listened {
  const { semitonesUp, lowestHz, highestHz } = INSTRUMENTS[instrument]
  const rate = recording.sampleRate
  const step = Math.max(1, Math.round(TUNING.stepSeconds * rate))
  const sound = pitchFilter(recording.samples, rate)
  const count = Math.floor(sound.length / step)
  const timeOf = (reading: number) => recording.startTime + (reading * step) / rate
  const loudness = loudnessAt(sound, step, Math.round(TUNING.loudnessWindowSeconds * rate), count)
  const roomDb = roomLevel(loudness, timeOf, quietUntil)
  const soundDb = roomDb + TUNING.soundAboveRoomDb

  const detector = createDetector(PITCH_SLICE_LENGTH)
  const half = PITCH_SLICE_LENGTH >> 1
  const pitchOf = (reading: number): number | null => {
    const centre = reading * step
    if (centre < half || centre + half > sound.length) return null
    const [hz, clarity] = detector.findPitch(sound.subarray(centre - half, centre + half), rate)
    if (clarity < MIN_CLARITY || hz < lowestHz || hz > highestHz) return null
    return writtenNumber(hz, semitonesUp)
  }

  const notes: PlayedNote[] = []
  const shortest = TUNING.shortestNoteSeconds * rate / step
  let reading = 0
  while (reading < count) {
    if (loudness[reading] < soundDb) {
      reading++
      continue
    }
    // One stretch of sound, between silences
    let end = reading
    while (end < count && loudness[end] >= soundDb) end++
    const edges = [reading, ...tongueCuts(loudness, reading, end), end]
    for (let piece = 0; piece + 1 < edges.length; piece++) {
      for (const note of notesByPitch(pitchOf, edges[piece], edges[piece + 1])) {
        if (note.end - note.start < shortest || note.pitches.length < TUNING.newNoteReadings) continue
        const exact = median(note.pitches)
        const pitch = Math.round(exact)
        notes.push({
          start: timeOf(note.start),
          end: timeOf(note.end),
          pitch,
          cents: Math.round((exact - pitch) * 100) + 0, // + 0 turns -0 into 0
        })
      }
    }
    reading = end
  }
  return { notes: joinOctaveSlips(notes), roomDb }
}
