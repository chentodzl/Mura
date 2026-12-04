// The filters that take the metronome clicks out of the sound before reading its
// pitch, done in plain maths instead of in the browser's audio graph. Live listening
// uses the browser's own filters (see recorder.ts); a take is filtered with this
// after Stop. The maths is the Web Audio standard's (the Audio EQ Cookbook), checked
// against Chrome in clickStress.test.ts, so both hear the same thing.

import {
  CLICK_NOTCH_Q,
  CLICK_NOTCHES_HZ,
  FLAT_FILTER_Q_DB,
  PITCH_FILTER_HZ,
  PITCH_FILTER_STAGES,
} from '../recording/recorder'

/** The low-pass filters, then a notch at each click's pitch, like recorder.ts. */
export function pitchFilter(sound: Float32Array, sampleRate: number): Float32Array {
  let out = sound
  for (let stage = 0; stage < PITCH_FILTER_STAGES; stage++) {
    out = lowpass(out, sampleRate, PITCH_FILTER_HZ, FLAT_FILTER_Q_DB)
  }
  for (const hz of CLICK_NOTCHES_HZ) out = notch(out, sampleRate, hz, CLICK_NOTCH_Q)
  return out
}

// Web Audio gives a low-pass filter's Q in decibels
function lowpass(sound: Float32Array, rate: number, cutoff: number, qDb: number) {
  const w0 = (2 * Math.PI * cutoff) / rate
  const alpha = Math.sin(w0) / (2 * 10 ** (qDb / 20))
  const cos = Math.cos(w0)
  return biquad(sound, [(1 - cos) / 2, 1 - cos, (1 - cos) / 2], [1 + alpha, -2 * cos, 1 - alpha])
}

// ...and a notch's Q as a plain number
function notch(sound: Float32Array, rate: number, centre: number, q: number) {
  const w0 = (2 * Math.PI * centre) / rate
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
