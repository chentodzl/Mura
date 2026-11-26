// Stress tests: can Murora still read the note when the metronome is loud?
//
// During practice the metronome must be loud enough to hear over the sax, and on
// a laptop its speakers sit a few centimetres from the mic while the sax is a
// metre away. So at the mic a click can be much louder than the note. These
// tests mix real-shaped clicks (with room echo) into sax-like notes, run them
// through the same filters as the app, and check every pitch reading.

import { describe, expect, it } from 'vitest'
import { BEAT_ONE_HZ, CLICK_HZ } from '../metronome/metronome'
import { PITCH_SLICE_LENGTH } from '../recording/recorder'
import {
  addAt,
  centsBetween,
  filterLossDb,
  metronomeClick,
  pitchFilter,
  RATE,
  saxNote,
  seconds,
  withEcho,
} from '../test/soundLab'
import { PitchReader } from './pitchReader'

// The test filter maths must match the browser's, or these tests prove nothing.
// Measured in Chrome with the same filters (OfflineAudioContext, 2026-11-26).
describe('the test filter matches Chrome', () => {
  it.each([
    [140, 0],
    [830, -1.6],
    [1400, -8.4],
  ])('a %s Hz tone loses %s dB', (hz, chromeDb) => {
    expect(filterLossDb(hz)).toBeCloseTo(chromeDb, 1)
  })

  it.each([CLICK_HZ, BEAT_ONE_HZ])('a steady %s Hz click tone is cut to nothing', (hz) => {
    expect(filterLossDb(hz)).toBeLessThan(-100)
  })
})

const BEAT = 0.5 // 120 BPM
const NOTE_PEAK = 0.2

const NOTE_SETS = {
  // Sounding pitches. Written for alto, these are about: low B♭–D, C–A, D–F, altissimo A–C
  low: [138.59, 155.56, 174.61, 185.0],
  middle: [311.13, 349.23, 392.0, 415.3, 466.16, 523.25],
  high: [698.46, 783.99, 830.61],
  altissimo: [1108.73, 1244.51, 1396.91],
}

type Note = { start: number; length: number; hz: number }

// One bar of 4/4: a click on every beat (beat 1 higher and louder, as in the app),
// with either one long note or staccato 16ths whose on-beat notes start exactly
// on the click. Returns every reading taken while a note sounds.
function practise(pattern: 'long' | 'staccato', pitches: number[], clickDbAboveNote: number) {
  const length = seconds(2.2)
  const sound = new Float32Array(length)
  const notes: Note[] =
    pattern === 'long'
      ? [{ start: seconds(0.05), length: seconds(2.1), hz: pitches[0] }]
      : Array.from({ length: 16 }, (_, i) => ({
          start: seconds(0.1 + (i * BEAT) / 4),
          length: seconds(0.06), // short and detached: 60 ms of a 125 ms 16th
          hz: pitches[i % pitches.length],
        }))
  for (const note of notes) addAt(sound, saxNote(note.hz, note.length, NOTE_PEAK), note.start)

  const clickPeak = NOTE_PEAK * 10 ** (clickDbAboveNote / 20)
  for (let beat = 0; beat < 4; beat++) {
    const beatOne = beat === 0
    const click = metronomeClick(beatOne ? BEAT_ONE_HZ : CLICK_HZ, beatOne ? clickPeak / 0.6 : clickPeak)
    addAt(sound, withEcho(click), seconds(0.1 + beat * BEAT))
  }

  const heard = pitchFilter(sound)
  const reader = new PitchReader(PITCH_SLICE_LENGTH)
  const readings: { cents: number | null }[] = []
  const hop = seconds(0.005) // a reading every 5 ms
  for (let start = 0; start + PITCH_SLICE_LENGTH <= length; start += hop) {
    // Slices fully inside a note, from 5 ms in: the very first slice catches the
    // note before it has started properly, even with no clicks at all
    const note = notes.find((n) => start >= n.start + hop && start + PITCH_SLICE_LENGTH <= n.start + n.length)
    if (!note) continue
    const hz = reader.read(heard.subarray(start, start + PITCH_SLICE_LENGTH), RATE)
    readings.push({ cents: hz === null ? null : centsBetween(hz, note.hz) })
  }
  return readings
}

describe('reading notes with a loud metronome', () => {
  const cases = (['long', 'staccato'] as const).flatMap((pattern) =>
    (Object.keys(NOTE_SETS) as (keyof typeof NOTE_SETS)[]).flatMap((set) =>
      [0, 10, 20, 30].map((db) => [pattern, set, db] as const),
    ),
  )

  it.each(cases)(
    '%s %s notes, with clicks %s dB louder than the note: every reading within 6 cents',
    (pattern, set, db) => {
      const readings = practise(pattern, NOTE_SETS[set], db)
      expect(readings.length).toBeGreaterThan(50)
      const missed = readings.filter((r) => r.cents === null)
      const worst = Math.max(...readings.map((r) => Math.abs(r.cents ?? 0)))
      expect(missed).toHaveLength(0)
      expect(worst).toBeLessThan(6)
    },
  )
})
