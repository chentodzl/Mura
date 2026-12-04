// Tools for testing what the microphone hears, without a browser.
// They build sounds sample by sample (sax notes, metronome clicks, echo) and run
// them through the same filter maths the browser uses.

import { CLICK_FADE_IN_SECONDS, CLICK_SECONDS } from '../metronome/metronome'
import { pitchFilter as appPitchFilter } from '../pitch/clickFilter'

export const RATE = 48000

export function seconds(s: number) {
  return Math.round(s * RATE)
}

// A sax-like note: strong overtones on top of the main pitch, with a 5 ms fade
// in and out (a real tongued note doesn't start or stop in zero time)
export function saxNote(hz: number, length: number, peak: number) {
  const overtones = [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12]
  const fade = seconds(0.005)
  const note = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const t = i / RATE
    let sample = 0
    overtones.forEach((level, k) => (sample += level * Math.sin(2 * Math.PI * hz * (k + 1) * t)))
    note[i] = sample * Math.min(1, i / fade, (length - i) / fade)
  }
  return scaleToPeak(note, peak)
}

// One metronome click, shaped exactly like the real one: a 3 ms fade in, then
// a fast fade out to nothing by 30 ms
export function metronomeClick(hz: number, peak: number) {
  const length = seconds(CLICK_SECONDS)
  const fadeIn = CLICK_FADE_IN_SECONDS
  const click = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const t = i / RATE
    const volume =
      t < fadeIn ? (peak * t) / fadeIn : peak * (0.001 / peak) ** ((t - fadeIn) / (CLICK_SECONDS - fadeIn))
    click[i] = volume * Math.sin(2 * Math.PI * hz * t)
  }
  return click
}

// A room's echo: the same sound again, a little later and quieter
export function withEcho(sound: Float32Array, echoes = [{ delay: 0.012, level: 0.5 }, { delay: 0.031, level: 0.3 }]) {
  const longest = Math.max(...echoes.map((echo) => seconds(echo.delay)))
  const out = new Float32Array(sound.length + longest)
  out.set(sound)
  for (const echo of echoes) addAt(out, sound, seconds(echo.delay), echo.level)
  return out
}

// Adds one sound into another, starting at a sample
export function addAt(into: Float32Array, sound: Float32Array, start: number, level = 1) {
  for (let i = 0; i < sound.length && start + i < into.length; i++) into[start + i] += sound[i] * level
}

function scaleToPeak(sound: Float32Array, peak: number) {
  const loudest = sound.reduce((max, s) => Math.max(max, Math.abs(s)), 0)
  return sound.map((s) => (s * peak) / loudest)
}

// The same filters Mura puts before the pitch reader (see pitch/clickFilter.ts)
export function pitchFilter(sound: Float32Array) {
  return appPitchFilter(sound, RATE)
}

// How much quieter a steady tone comes out of the filter, in dB
export function filterLossDb(hz: number) {
  const tone = Float32Array.from({ length: RATE }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE))
  const out = pitchFilter(tone).subarray(RATE / 10) // skip the filter's first moment
  const rms = Math.sqrt(out.reduce((sum, s) => sum + s * s, 0) / out.length)
  return 20 * Math.log10(rms / Math.SQRT1_2)
}

export function centsBetween(a: number, b: number) {
  return 1200 * Math.log2(a / b)
}

// One note of a fake phrase. Times in seconds.
export type PhraseNote = {
  hz: number
  start: number
  length: number
  peak?: number // default 0.2
  // How it starts: 'tongue' (from nothing, 5 ms), 'slur' (straight from the note before,
  // no break), or a soft tongue that only dips the sound by this many dB for 20 ms
  attack?: 'tongue' | 'slur' | number
  vibratoCents?: number // the pitch wobbles this far up and down, 5 times a second
}

const OVERTONES = [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12]
const OVERTONE_SUM = OVERTONES.reduce((a, b) => a + b)

// A fake played phrase, like a sax: slurred notes change pitch with no break in the
// sound, tongued ones start from nothing. Silence before, between and after.
export function phrase(notes: PhraseNote[], totalSeconds: number) {
  const out = new Float32Array(seconds(totalSeconds))
  const fade = seconds(0.005)
  const phases = OVERTONES.map(() => 0)
  notes.forEach((note, n) => {
    const from = seconds(note.start)
    const to = Math.min(out.length, seconds(note.start + note.length))
    const next = notes[n + 1]
    // Slurred and soft-tongued notes carry straight on from the note before
    const joinedIn = note.attack !== undefined && note.attack !== 'tongue'
    const joinedOut = next?.attack !== undefined && next.attack !== 'tongue' && seconds(next.start) <= to
    const softDip = typeof note.attack === 'number' ? 10 ** (-note.attack / 20) : 1
    const peak = (note.peak ?? 0.2) / OVERTONE_SUM
    if (!joinedIn) phases.fill(0)
    for (let i = from; i < to; i++) {
      const t = (i - from) / RATE
      let volume = 1
      if (typeof note.attack === 'number') {
        // A 20 ms dip at the start: down, then back up
        volume = t < 0.02 ? softDip + (1 - softDip) * Math.abs(1 - t / 0.01) : 1
      } else if (!joinedIn) {
        volume = Math.min(1, (i - from) / fade)
      }
      if (!joinedOut) volume = Math.min(volume, (to - i) / fade)
      const wobble = note.vibratoCents ? 2 ** ((note.vibratoCents * Math.sin(2 * Math.PI * 5 * t)) / 1200) : 1
      let sample = 0
      OVERTONES.forEach((level, k) => {
        phases[k] += (2 * Math.PI * note.hz * wobble * (k + 1)) / RATE
        sample += level * Math.sin(phases[k])
      })
      out[i] += sample * peak * volume
    }
  })
  return out
}

// Room noise (a fan, traffic): random hiss at this level, the same every run
export function roomNoise(length: number, level: number, seed = 1) {
  let state = seed
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
  return Float32Array.from({ length }, () => (random() * 2 - 1) * level)
}

// The sounding pitch (Hz) of a written alto note, as a MIDI number (written C4 = 60)
export function altoHz(written: number) {
  return 440 * 2 ** ((written - 9 - 69) / 12)
}
