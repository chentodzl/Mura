// The instruments Mura can listen to. Saxophones are transposing instruments: the
// note on the page isn't the note that sounds, so each one says how far to move a
// heard pitch up to get the written note.

export type Instrument = 'alto' | 'tenor'

export type InstrumentInfo = {
  name: string
  // Semitones from the sounding note up to the written one
  semitonesUp: number
  // The sounding range, with some room. Anything outside (a stray metronome click
  // at 2,500 Hz, a hum at 50 Hz) can't be a note.
  lowestHz: number
  highestHz: number
}

export const INSTRUMENTS: Record<Instrument, InstrumentInfo> = {
  // In E♭: a written C sounds as the E♭ a major sixth lower. Low B♭ sounds at about
  // 139 Hz; altissimo goes up to about 1,400 Hz.
  alto: { name: 'Alto saxophone', semitonesUp: 9, lowestHz: 120, highestHz: 1600 },
  // In B♭: a written C sounds as the B♭ a major ninth (an octave and a step) lower.
  // Low B♭ sounds at about 104 Hz; altissimo goes up to about 1,000 Hz.
  tenor: { name: 'Tenor saxophone', semitonesUp: 14, lowestHz: 90, highestHz: 1200 },
}

export const DEFAULT_INSTRUMENT: Instrument = 'alto'

export function isInstrument(value: unknown): value is Instrument {
  return typeof value === 'string' && value in INSTRUMENTS
}
