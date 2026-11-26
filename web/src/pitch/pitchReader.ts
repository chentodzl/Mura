import { PitchDetector } from 'pitchy'
import { noteFromHz, type HeardNote } from './notes'

// The sounding range of an alto sax, with some room: low B♭ sounds at about
// 139 Hz, and altissimo goes up to about 1,400 Hz. Anything outside (a stray
// metronome click at 2,500 Hz, a hum at 50 Hz) can't be a note.
export const LOWEST_HZ = 120
export const HIGHEST_HZ = 1600

// How sure pitchy must be (0 to 1). Breath, key clicks and room noise score lower.
export const MIN_CLARITY = 0.9

// Quieter than this is treated as silence (0 dB is as loud as the mic goes)
const MIN_VOLUME_DB = -50

// Finds the pitch in one short slice of sound, with pitchy (McLeod Pitch Method)
export class PitchReader {
  private readonly detector: PitchDetector<Float32Array>

  constructor(sliceLength: number) {
    this.detector = PitchDetector.forFloat32Array(sliceLength)
    this.detector.minVolumeDecibels = MIN_VOLUME_DB
  }

  // The pitch in Hz, or null when there's no clear note
  read(slice: Float32Array, sampleRate: number): number | null {
    const [hz, clarity] = this.detector.findPitch(slice, sampleRate)
    if (clarity < MIN_CLARITY || hz < LOWEST_HZ || hz > HIGHEST_HZ) return null
    return hz
  }
}

// Keeps the note on screen steady enough to read. pitchy answers about 60
// times a second, and on its own the number would flicker.
export class NoteSmoother {
  private shown: HeardNote | null = null
  private cents = 0
  private lastHeardAt = -Infinity

  // A short gap (between tongued notes, a breath) keeps the last note showing
  static readonly HOLD_MS = 150
  // How much each new reading moves the cents: lower is steadier but slower
  static readonly FOLLOW = 0.35

  update(hz: number | null, nowMs: number): HeardNote | null {
    if (hz === null) {
      if (nowMs - this.lastHeardAt > NoteSmoother.HOLD_MS) this.shown = null
      return this.shown
    }
    const note = noteFromHz(hz)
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
