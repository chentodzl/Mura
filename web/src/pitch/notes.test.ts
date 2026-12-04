import { describe, expect, it } from 'vitest'
import { isInTune, noteFromHz, writtenNumber } from './notes'

describe('noteFromHz', () => {
  it('names the written note for an alto sax: a sounding B♭ is a written G', () => {
    expect(noteFromHz(466.16)).toEqual({ name: 'G', cents: 0 })
  })

  it('names the written C when the alto sounds an E♭', () => {
    expect(noteFromHz(311.13)).toEqual({ name: 'C', cents: 0 })
  })

  it('names the lowest alto note, written B♭, sounding D♭', () => {
    expect(noteFromHz(138.59).name).toBe('B♭')
  })

  it('gives the sounding note when not transposed', () => {
    expect(noteFromHz(440, 0)).toEqual({ name: 'A', cents: 0 })
  })

  it('says how many cents sharp or flat', () => {
    // 10 cents is a frequency ratio of 2^(10/1200)
    expect(noteFromHz(440 * 2 ** (10 / 1200), 0)).toEqual({ name: 'A', cents: 10 })
    expect(noteFromHz(440 * 2 ** (-25 / 1200), 0)).toEqual({ name: 'A', cents: -25 })
  })

  it('rounds to the nearest note past half a semitone', () => {
    expect(noteFromHz(440 * 2 ** (60 / 1200), 0)).toEqual({ name: 'B♭', cents: -40 })
  })
})

describe('isInTune', () => {
  it('allows 10 cents either way', () => {
    expect(isInTune(0)).toBe(true)
    expect(isInTune(10)).toBe(true)
    expect(isInTune(-10)).toBe(true)
    expect(isInTune(11)).toBe(false)
    expect(isInTune(-22)).toBe(false)
  })
})

describe('writtenNumber', () => {
  it('gives the written note as an exact MIDI number: a sounding E♭4 is a written C5', () => {
    expect(writtenNumber(311.127)).toBeCloseTo(72, 3)
  })

  it('keeps how far off it is: 50 cents sharp is half a note up', () => {
    expect(writtenNumber(311.127 * 2 ** (50 / 1200))).toBeCloseTo(72.5, 3)
  })
})
