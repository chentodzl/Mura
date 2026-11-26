import { describe, expect, it } from 'vitest'
import { clampTempo, DEFAULT_TEMPO, MAX_TEMPO, MIN_TEMPO, secondsPerBeat } from './tempo'

describe('clampTempo', () => {
  it('keeps a tempo that is already in range', () => {
    expect(clampTempo(90)).toBe(90)
  })

  it('rounds to a whole number', () => {
    expect(clampTempo(90.6)).toBe(91)
  })

  it('keeps tempos inside the range', () => {
    expect(clampTempo(0)).toBe(MIN_TEMPO)
    expect(clampTempo(-5)).toBe(MIN_TEMPO)
    expect(clampTempo(10000)).toBe(MAX_TEMPO)
  })

  it('uses the default for something that is not a number', () => {
    expect(clampTempo(Number.NaN)).toBe(DEFAULT_TEMPO)
    expect(clampTempo(Infinity)).toBe(DEFAULT_TEMPO)
  })
})

describe('secondsPerBeat', () => {
  it('turns BPM into the time between beats', () => {
    expect(secondsPerBeat(60)).toBe(1)
    expect(secondsPerBeat(120)).toBe(0.5)
  })
})
