import { describe, expect, it } from 'vitest'
import { TAP_RESET_MS, TapTempo } from './tapTempo'

// Taps `count` times, `gap` milliseconds apart, from `start`; returns the last result
function tapEvery(tapTempo: TapTempo, gap: number, count: number, start = 0) {
  let bpm: number | null = null
  for (let i = 0; i < count; i++) bpm = tapTempo.tap(start + i * gap)
  return bpm
}

describe('TapTempo', () => {
  it('needs 2 taps before it gives a tempo', () => {
    const tapTempo = new TapTempo()
    expect(tapTempo.tap(0)).toBeNull()
    expect(tapTempo.tap(500)).toBe(120)
  })

  it('turns the gap between taps into beats per minute', () => {
    expect(tapEvery(new TapTempo(), 1000, 3)).toBe(60)
    expect(tapEvery(new TapTempo(), 500, 3)).toBe(120)
    expect(tapEvery(new TapTempo(), 667, 4)).toBe(90)
  })

  it('averages uneven taps', () => {
    const tapTempo = new TapTempo()
    // Gaps of 480, 520, 490 and 510 ms average to 500 ms, which is 120 BPM
    for (const time of [0, 480, 1000, 1490]) tapTempo.tap(time)
    expect(tapTempo.tap(2000)).toBe(120)
  })

  it('follows a change of speed using only the last 5 taps', () => {
    const tapTempo = new TapTempo()
    tapEvery(tapTempo, 1000, 5) // 60 BPM
    // Four quicker taps push the slow ones out
    const bpm = tapEvery(tapTempo, 500, 5, 4500)
    expect(bpm).toBe(120)
    expect(tapTempo.count).toBe(5)
  })

  it('starts fresh after a pause', () => {
    const tapTempo = new TapTempo()
    tapEvery(tapTempo, 500, 4)
    expect(tapTempo.tap(1500 + TAP_RESET_MS + 1)).toBeNull()
    expect(tapTempo.count).toBe(1)
  })

  it("doesn't start fresh at the slowest tempo (2 s between taps)", () => {
    expect(tapEvery(new TapTempo(), 2000, 3)).toBe(30)
  })

  it('keeps the tempo inside the range', () => {
    expect(tapEvery(new TapTempo(), 100, 3)).toBe(240) // 600 BPM is too fast
  })

  it('starts fresh if time goes backwards', () => {
    const tapTempo = new TapTempo()
    tapTempo.tap(1000)
    expect(tapTempo.tap(500)).toBeNull()
  })
})
