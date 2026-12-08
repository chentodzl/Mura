// Fake takes, built sample by sample (see test/soundLab.ts), with the notes known
// exactly. Real recordings should join these once there are some.

import { describe, expect, it } from 'vitest'
import { BEAT_ONE_HZ, CLICK_HZ } from '../metronome/metronome'
import type { Recording } from '../recording/recorder'
import {
  addAt,
  altoHz,
  metronomeClick,
  phrase,
  RATE,
  roomNoise,
  seconds,
  withEcho,
  type PhraseNote,
} from '../test/soundLab'
import { findPlayedNotes, joinOctaveSlips, type PlayedNote } from './playedNotes'

// The take's first sample is at 10 s on the audio clock; the first second is the
// get-ready pause, so the room can be measured
const START = 10
const PAUSE_ENDS = START + 1

function take(sound: Float32Array): Recording {
  return { sampleRate: RATE, startTime: START, samples: sound }
}

// Written alto notes (MIDI numbers), one after another from 1 s, each `length` long
function line(written: number[], length: number, attack: PhraseNote['attack'], gap = 0): PhraseNote[] {
  return written.map((note, i) => ({
    hz: altoHz(note),
    start: 1 + i * (length + gap),
    length,
    attack: i === 0 ? 'tongue' : attack,
  }))
}

function play(notes: PhraseNote[], extra?: (sound: Float32Array) => void) {
  const end = Math.max(...notes.map((note) => note.start + note.length)) + 0.5
  const sound = phrase(notes, end)
  extra?.(sound)
  return sound
}

// Every played note found once, on the right note, starting within 15 ms
function expectFound(found: PlayedNote[], played: PhraseNote[], written: number[]) {
  expect(found.map((note) => note.pitch)).toEqual(written)
  found.forEach((note, i) => {
    expect(Math.abs(note.start - (START + played[i].start))).toBeLessThan(0.015)
    expect(Math.abs(note.cents)).toBeLessThanOrEqual(5)
  })
}

const C_MAJOR = [60, 62, 64, 65, 67, 69, 71, 72]

describe('findPlayedNotes', () => {
  it('finds slurred notes where the pitch moves', () => {
    const played = line(C_MAJOR, 0.25, 'slur')
    expectFound(findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes, played, C_MAJOR)
  })

  it('finds tongued notes with a little silence between them', () => {
    const played = line(C_MAJOR, 0.2, 'tongue', 0.05)
    const found = findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes
    expectFound(found, played, C_MAJOR)
    found.forEach((note, i) => {
      expect(Math.abs(note.end - (START + played[i].start + played[i].length))).toBeLessThan(0.02)
    })
  })

  it('counts repeated notes separately when tongued hard', () => {
    const played = line([67, 67, 67, 67], 0.2, 'tongue', 0.02)
    expectFound(findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes, played, [67, 67, 67, 67])
  })

  it('counts repeated notes separately when tongued softly (a 12 dB dip)', () => {
    const played = line([67, 67, 67, 67], 0.25, 12)
    expectFound(findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes, played, [67, 67, 67, 67])
  })

  it('hears one note through vibrato', () => {
    const played: PhraseNote[] = [{ hz: altoHz(67), start: 1, length: 2, vibratoCents: 25 }]
    const found = findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes
    expectFound(found, played, [67])
  })

  it('says how sharp or flat a note is', () => {
    const sharp = altoHz(64) * 2 ** (30 / 1200)
    const flat = altoHz(69) * 2 ** (-20 / 1200)
    const played = line([64, 69], 0.5, 'tongue', 0.1)
    played[0].hz = sharp
    played[1].hz = flat
    const found = findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes
    expect(found.map((note) => [note.pitch, note.cents])).toEqual([[64, 30], [69, -20]])
  })

  it('covers the whole alto range, from low B♭ to altissimo', () => {
    const written = [58, 63, 70, 77, 84, 91, 96]
    const played = line(written, 0.3, 'tongue', 0.05)
    expectFound(findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes, played, written)
  })

  it('keeps up with slurred 16th-note triplets at 160 BPM (62 ms each)', () => {
    const written = [72, 73, 74, 75, 76, 77, 78, 79, 78, 77, 76, 75]
    const played = line(written, 60 / 160 / 6, 'slur')
    expectFound(findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes, played, written)
  })

  it('names notes as written for a tenor, down to its low B♭', () => {
    // A tenor sounds 14 semitones below the written note
    const written = [58, 60, 65, 72, 84]
    const played = written.map((note, i) => ({ hz: 440 * 2 ** ((note - 14 - 69) / 12), start: 1 + i * 0.4, length: 0.3 }))
    const found = findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS, instrument: 'tenor' }).notes
    expectFound(found, played, written)
  })

  it('ignores a squeak shorter than 40 ms', () => {
    const played: PhraseNote[] = [
      { hz: altoHz(60), start: 1, length: 0.4 },
      { hz: altoHz(84), start: 1.6, length: 0.025 },
      { hz: altoHz(62), start: 2, length: 0.4 },
    ]
    expect(findPlayedNotes(take(play(played)), { quietUntil: PAUSE_ENDS }).notes.map((note) => note.pitch)).toEqual([60, 62])
  })

  it('hears nothing in silence, or in breath with no pitch', () => {
    const silent = new Float32Array(seconds(3))
    expect(findPlayedNotes(take(silent), { quietUntil: PAUSE_ENDS }).notes).toEqual([])
    const breath = new Float32Array(seconds(3))
    addAt(breath, roomNoise(seconds(0.5), 0.1), seconds(1.5)) // a loud breath, all hiss
    expect(findPlayedNotes(take(breath), { quietUntil: PAUSE_ENDS }).notes).toEqual([])
  })

  describe('in different rooms and setups', () => {
    const played = line([60, 64, 67, 67, 72], 0.25, 'tongue', 0.04)
    const written = [60, 64, 67, 67, 72]

    it('works in a noisy room, measured during the get-ready pause', () => {
      const noisy = play(played, (sound) => {
        const noise = roomNoise(sound.length, 0.03)
        for (let i = 0; i < sound.length; i++) sound[i] += noise[i]
      })
      const { notes, roomDb } = findPlayedNotes(take(noisy), { quietUntil: PAUSE_ENDS })
      // The hiss, after the click filters keep only its low part
      expect(roomDb).toBeGreaterThan(-55)
      expectFound(notes, played, written)
    })

    it('works with the iPad far away (everything 40 dB quieter)', () => {
      const far = play(played).map((sample) => sample * 0.01)
      expectFound(findPlayedNotes(take(far), { quietUntil: PAUSE_ENDS }).notes, played, written)
    })

    it('works with a loud metronome (clicks 20 dB louder than the sax, with echo)', () => {
      const withClicks = play(played, (sound) => {
        for (let beat = 0; beat * 0.5 + 0.5 < sound.length / RATE; beat++) {
          const hz = beat % 4 === 0 ? BEAT_ONE_HZ : CLICK_HZ
          addAt(sound, withEcho(metronomeClick(hz, 0.2 * 10)), seconds(0.5 + beat * 0.5))
        }
      })
      expectFound(findPlayedNotes(take(withClicks), { quietUntil: PAUSE_ENDS }).notes, played, written)
    })

    it('works without a get-ready pause, using the quietest moments instead', () => {
      expectFound(findPlayedNotes(take(play(played))).notes, played, written)
    })
  })
})

describe('joinOctaveSlips', () => {
  const note = (pitch: number, start: number, end: number): PlayedNote => ({ pitch, start, end, cents: 0 })

  it('makes F4, F5, F4 running into each other one F4', () => {
    expect(joinOctaveSlips([note(65, 1, 1.5), note(77, 1.5, 1.65), note(65, 1.65, 2)])).toEqual([note(65, 1, 2)])
  })

  it('handles several flickers in one long note', () => {
    const flickers = [note(65, 1, 1.3), note(77, 1.3, 1.4), note(65, 1.4, 1.7), note(77, 1.7, 1.8), note(65, 1.8, 2)]
    expect(joinOctaveSlips(flickers)).toEqual([note(65, 1, 2)])
  })

  it('joins a very short octave slip at a note’s start into that note', () => {
    expect(joinOctaveSlips([note(72, 1, 1.4), note(62, 1.4, 1.45), note(74, 1.45, 2)])).toEqual([
      note(72, 1, 1.4),
      note(74, 1.4, 2),
    ])
  })

  it('joins a very short octave slip at a note’s end into that note', () => {
    expect(joinOctaveSlips([note(74, 1, 1.5), note(62, 1.5, 1.55), note(72, 1.55, 2)])).toEqual([
      note(74, 1, 1.55),
      note(72, 1.55, 2),
    ])
  })

  it('keeps real octave leaps', () => {
    const leaps = [note(65, 1, 1.25), note(77, 1.25, 1.5), note(65, 1.5, 1.75)] // 8th notes at 120 BPM
    expect(joinOctaveSlips(leaps)).toEqual(leaps)
  })

  it('keeps a short octave note that’s tongued, not run into', () => {
    const tongued = [note(65, 1, 1.4), note(77, 1.43, 1.48), note(65, 1.51, 2)]
    expect(joinOctaveSlips(tongued)).toEqual(tongued)
  })

  it('keeps short notes that aren’t an octave apart', () => {
    const grace = [note(62, 1, 1.05), note(64, 1.05, 1.5)]
    expect(joinOctaveSlips(grace)).toEqual(grace)
  })

  it('doesn’t change the list it was given', () => {
    const found = [note(62, 1.4, 1.45), note(74, 1.45, 2)]
    joinOctaveSlips(found)
    expect(found[1].start).toBe(1.45)
  })
})
