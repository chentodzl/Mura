// How late the mic hears things: from when Mura plays a click to when that click shows
// up in the recording (speaker delay + air + mic delay). Measured on every take from
// the count-in clicks, so it fits that device, its speakers (Bluetooth adds a lot) and
// where it stands.
//
// The player hears the click late by the speaker delay, plays along with it, and their
// sound reaches the recording late by the mic delay: the same total. So taking this off
// a played note's time lines it up with the beat it was meant for.

import { BEAT_ONE_HZ, CLICK_FADE_IN_SECONDS, CLICK_HZ, CLICK_SECONDS } from '../metronome/metronome'
import type { Recording } from '../recording/recorder'

// Bluetooth speakers can add 150–300 ms; later than this isn't looked for
export const LONGEST_DELAY_SECONDS = 0.35
// A click must stand this far above the quiet around it to count as heard
const HEARD_ABOVE_DB = 20
// Clicks measured further apart than this don't agree, so the answer isn't trusted
const MOST_SPREAD_SECONDS = 0.015
// Each look at the click pitches covers 2 ms, every half a millisecond
const LOOK_SECONDS = 0.002
const LOOK_STEP_SECONDS = 0.0005

/** When each count-in click played, on the audio clock. */
export function countInClicks(musicStart: number, tempo: number, countInBeats: number): number[] {
  return Array.from({ length: countInBeats }, (_, i) => musicStart - ((countInBeats - i) * 60) / tempo)
}

/** How strong one pitch is in a short piece of sound (the Goertzel method). */
function strengthAt(samples: Float32Array, from: number, length: number, hz: number, rate: number) {
  const k = 2 * Math.cos((2 * Math.PI * hz) / rate)
  let [s1, s2] = [0, 0]
  for (let i = from; i < from + length; i++) {
    const s0 = samples[i] + k * s1 - s2
    ;[s2, s1] = [s1, s0]
  }
  return s1 * s1 + s2 * s2 - k * s1 * s2
}

/** When a click starts in [from, to) seconds into the sound, or null if none is clearly there. */
function clickOnset(samples: Float32Array, rate: number, from: number, to: number): number | null {
  const look = Math.round(LOOK_SECONDS * rate)
  const step = Math.max(1, Math.round(LOOK_STEP_SECONDS * rate))
  const first = Math.max(0, Math.round(from * rate))
  const last = Math.min(samples.length - look, Math.round(to * rate))
  const strengths: number[] = []
  for (let at = first; at <= last; at += step) {
    strengths.push(
      strengthAt(samples, at, look, CLICK_HZ, rate) + strengthAt(samples, at, look, BEAT_ONE_HZ, rate),
    )
  }
  if (strengths.length < 3) return null
  const peak = Math.max(...strengths)
  const quiet = [...strengths].sort((a, b) => a - b)[strengths.length >> 1]
  if (peak <= 0 || peak < quiet * 10 ** (HEARD_ABOVE_DB / 10)) return null
  // Where it first reaches half its height (a quarter of its strength)
  const onset = strengths.findIndex((strength) => strength >= peak / 4)
  return (first + onset * step + look / 2) / rate
}

// The detector reads a click's start a little late (it waits for half height), by the
// same amount every time. Measured once on a perfect click and taken off.
const lateness = new Map<number, number>()
function detectorLateness(rate: number): number {
  let late = lateness.get(rate)
  if (late === undefined) {
    const at = 0.02
    const click = new Float32Array(Math.round(0.1 * rate))
    const fadeIn = CLICK_FADE_IN_SECONDS
    for (let i = 0; i < Math.round(CLICK_SECONDS * rate); i++) {
      const t = i / rate
      const volume = t < fadeIn ? t / fadeIn : 0.001 ** ((t - fadeIn) / (CLICK_SECONDS - fadeIn))
      click[Math.round(at * rate) + i] = volume * Math.sin(2 * Math.PI * CLICK_HZ * t)
    }
    late = (clickOnset(click, rate, 0, 0.09) ?? at) - at
    lateness.set(rate, late)
  }
  return late
}

/**
 * The delay in seconds, from the clicks played at these audio-clock times, or null if
 * the clicks couldn't be heard clearly (headphones, a very quiet metronome, the player
 * playing over the count-in).
 */
export function measureMicDelay(recording: Recording, clicks: number[]): number | null {
  const { samples, sampleRate: rate, startTime } = recording
  const gap = clicks.length > 1 ? clicks[1] - clicks[0] : Infinity
  const longest = Math.min(LONGEST_DELAY_SECONDS, gap * 0.8)
  const late = detectorLateness(rate)
  const delays: number[] = []
  for (const click of clicks) {
    const at = click - startTime
    const heard = clickOnset(samples, rate, at - 0.01, at + longest)
    if (heard !== null) delays.push(heard - late - at)
  }
  if (delays.length < 2) return null
  delays.sort((a, b) => a - b)
  const middle = delays[delays.length >> 1]
  const agreeing = delays.filter((delay) => Math.abs(delay - middle) <= MOST_SPREAD_SECONDS)
  if (agreeing.length < 2 || agreeing.length * 2 < delays.length) return null
  return Math.max(0, agreeing[agreeing.length >> 1])
}
