// Turning a heard pitch (Hz) into the note the player reads on the sheet

import { INSTRUMENTS } from './instruments'

// An alto sax is in E♭: a written C sounds as the E♭ a major sixth lower.
// So the written note is 9 semitones above the sounding one (see instruments.ts).
export const ALTO_SAX_SEMITONES = INSTRUMENTS.alto.semitonesUp

// Within this many cents of the note counts as in tune. Leeway for vibrato and
// normal playing (a listener rarely hears less than about 5 cents).
export const IN_TUNE_CENTS = 10

// One spelling per note for now: the ones sax players see most. Later the
// sheet's key signature can choose (F♯ or G♭).
const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']

const A4_HZ = 440
const A4_NUMBER = 69 // the note numbers MIDI uses: middle C is 60

export type HeardNote = {
  name: string // the written note, without the octave
  cents: number // how far off the nearest note: + is sharp, - is flat, -50 to +50
}

/** The written note a heard pitch is, as an exact MIDI number (60.25 is C4, 25 cents sharp). */
export function writtenNumber(hz: number, semitonesUp = ALTO_SAX_SEMITONES): number {
  return A4_NUMBER + 12 * Math.log2(hz / A4_HZ) + semitonesUp
}

export function noteFromHz(hz: number, semitonesUp = ALTO_SAX_SEMITONES): HeardNote {
  const exact = writtenNumber(hz, semitonesUp)
  const nearest = Math.round(exact)
  return {
    name: NOTE_NAMES[((nearest % 12) + 12) % 12],
    cents: Math.round((exact - nearest) * 100) + 0, // + 0 turns -0 into 0
  }
}

export function isInTune(cents: number): boolean {
  return Math.abs(cents) <= IN_TUNE_CENTS
}
