import { clampTempo } from './tempo'

// How many recent taps to average: enough to smooth out one uneven tap,
// few enough to follow quickly if the player speeds up or slows down
const TAPS_TO_AVERAGE = 5
// A pause this long starts fresh. It's longer than the gap between taps at the
// slowest tempo (30 BPM = 2 s), so slow tapping never resets by accident.
export const TAP_RESET_MS = 2100

// Works out a tempo from taps: tap along at the speed you want, and the gaps
// between taps give the beats per minute
export class TapTempo {
  private taps: number[] = []

  // `time` is when the tap happened, in milliseconds. Returns the new tempo,
  // or null until there are at least 2 taps.
  tap(time: number): number | null {
    const last = this.taps.at(-1)
    if (last !== undefined && (time - last > TAP_RESET_MS || time <= last)) this.taps = []
    this.taps.push(time)
    if (this.taps.length > TAPS_TO_AVERAGE) this.taps.shift()
    if (this.taps.length < 2) return null

    const first = this.taps[0]
    const averageGap = (time - first) / (this.taps.length - 1)
    return clampTempo(60000 / averageGap)
  }

  // How many taps the current tempo comes from
  get count(): number {
    return this.taps.length
  }

  reset(): void {
    this.taps = []
  }
}
