import { PitchDetector } from 'pitchy'
import { DEFAULT_INSTRUMENT, INSTRUMENTS, type Instrument } from './instruments'
import { noteFromHz, type HeardNote } from './notes'

// How sure pitchy must be (0 to 1). Breath, key clicks and room noise score lower.
export const MIN_CLARITY = 0.9

// Quieter than this is treated as silence (0 dB is as loud as the mic goes)
const MIN_VOLUME_DB = -50

// How pitchy picks between the real note and the octave above it. It takes the first
// (highest) candidate that scores at least this share of the best one. On low notes,
// tenor especially, the octave above often scores about 0.9 of the real note, so with
// pitchy's own 0.9 a long low F flickered up to the F above and back. A higher share
// only lets the octave above win when it's nearly as strong as the real note.
// Tried on the tenor recordings from 0.9 to 0.99: 0.97 cut the most false notes
// without missing real ones (see feedback/realTakes.test.ts).
export const OCTAVE_CHOICE = 0.97

/** A pitchy detector set up the way Mura reads pitch, live and after a take. */
export function createDetector(sliceLength: number): PitchDetector<Float32Array> {
  const detector = PitchDetector.forFloat32Array(sliceLength)
  detector.clarityThreshold = OCTAVE_CHOICE
  return detector
}

// Finds the pitch in one short slice of sound, with pitchy (McLeod Pitch Method)
export class PitchReader {
  private readonly detector: PitchDetector<Float32Array>
  private readonly lowestHz: number
  private readonly highestHz: number

  constructor(sliceLength: number, instrument: Instrument = DEFAULT_INSTRUMENT) {
    this.detector = createDetector(sliceLength)
    this.detector.minVolumeDecibels = MIN_VOLUME_DB
    ;({ lowestHz: this.lowestHz, highestHz: this.highestHz } = INSTRUMENTS[instrument])
  }

  // The pitch in Hz, or null when there's no clear note
  read(slice: Float32Array, sampleRate: number): number | null {
    const [hz, clarity] = this.detector.findPitch(slice, sampleRate)
    if (clarity < MIN_CLARITY || hz < this.lowestHz || hz > this.highestHz) return null
    return hz
  }
}

// Keeps the note on screen steady enough to read. pitchy answers about 60
// times a second, and on its own the number would flicker.
export class NoteSmoother {
  private readonly semitonesUp: number
  private shown: HeardNote | null = null
  private cents = 0
  private lastHeardAt = -Infinity

  // A short gap (between tongued notes, a breath) keeps the last note showing
  static readonly HOLD_MS = 150
  // How much each new reading moves the cents: lower is steadier but slower
  static readonly FOLLOW = 0.35

  constructor(instrument: Instrument = DEFAULT_INSTRUMENT) {
    this.semitonesUp = INSTRUMENTS[instrument].semitonesUp
  }

  update(hz: number | null, nowMs: number): HeardNote | null {
    if (hz === null) {
      if (nowMs - this.lastHeardAt > NoteSmoother.HOLD_MS) this.shown = null
      return this.shown
    }
    const note = noteFromHz(hz, this.semitonesUp)
    this.lastHeardAt = nowMs
    // A new note jumps straight there; the same note glides
    this.cents =
      this.shown?.name === note.name
        ? this.cents + (note.cents - this.cents) * NoteSmoother.FOLLOW
        : note.cents
    this.shown = { name: note.name, cents: Math.round(this.cents) + 0 } // + 0 turns -0 into 0
    return this.shown
  }
}
