// Tools for testing what the microphone hears, without a browser.
// They build sounds sample by sample (sax notes, metronome clicks, echo) and run
// them through the same filter maths the browser uses.

import { CLICK_FADE_IN_SECONDS, CLICK_SECONDS } from '../metronome/metronome'
import {
  CLICK_NOTCH_Q,
  CLICK_NOTCHES_HZ,
  FLAT_FILTER_Q_DB,
  PITCH_FILTER_HZ,
  PITCH_FILTER_STAGES,
} from '../recording/recorder'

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

// The same filters Murora puts before the pitch reader, with the browser's maths
// from the Web Audio standard (the Audio EQ Cookbook): the low-pass filters,
// then a notch at each click's pitch
export function pitchFilter(sound: Float32Array) {
  let out = sound
  for (let stage = 0; stage < PITCH_FILTER_STAGES; stage++) {
    out = lowpass(out, PITCH_FILTER_HZ, FLAT_FILTER_Q_DB)
  }
  for (const hz of CLICK_NOTCHES_HZ) out = notch(out, hz, CLICK_NOTCH_Q)
  return out
}

// Web Audio gives a low-pass filter's Q in decibels
function lowpass(sound: Float32Array, cutoff: number, qDb: number) {
  const w0 = (2 * Math.PI * cutoff) / RATE
  const alpha = Math.sin(w0) / (2 * 10 ** (qDb / 20))
  const cos = Math.cos(w0)
  return biquad(sound, [(1 - cos) / 2, 1 - cos, (1 - cos) / 2], [1 + alpha, -2 * cos, 1 - alpha])
}

// ...and a notch's Q as a plain number
function notch(sound: Float32Array, centre: number, q: number) {
  const w0 = (2 * Math.PI * centre) / RATE
  const alpha = Math.sin(w0) / (2 * q)
  const cos = Math.cos(w0)
  return biquad(sound, [1, -2 * cos, 1], [1 + alpha, -2 * cos, 1 - alpha])
}

function biquad(sound: Float32Array, [b0, b1, b2]: number[], [a0, a1, a2]: number[]) {
  ;[b0, b1, b2, a1, a2] = [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
  const out = new Float32Array(sound.length)
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  for (let i = 0; i < sound.length; i++) {
    const x = sound[i]
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    ;[x2, x1, y2, y1] = [x1, x, y1, y]
    out[i] = y
  }
  return out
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
