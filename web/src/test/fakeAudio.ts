import { vi } from 'vitest'

// A stand-in for the browser's AudioContext, which the test page doesn't have.
// It makes no sound: it records when each click was booked to play, and lets
// tests move its clock forward with `currentTime`.
export class FakeAudioContext {
  static last: FakeAudioContext | undefined

  currentTime = 0
  destination = { name: 'speakers' }
  clickTimes: number[] = []
  outputs: { disconnect: ReturnType<typeof vi.fn> }[] = []
  resume = vi.fn(async () => {})
  close = vi.fn(async () => {})

  constructor() {
    FakeAudioContext.last = this
  }

  createOscillator() {
    return {
      frequency: { value: 0 },
      connect: (node: unknown) => node,
      start: (time: number) => this.clickTimes.push(time),
      stop: vi.fn(),
    }
  }

  createGain() {
    const gain = {
      gain: { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: (node: unknown) => node,
      disconnect: vi.fn(),
    }
    this.outputs.push(gain)
    return gain
  }
}

// Moves both the audio clock and the page's timers forward
export function advanceTime(context: FakeAudioContext, seconds: number) {
  const steps = Math.round(seconds / 0.025)
  for (let i = 0; i < steps; i++) {
    context.currentTime += 0.025
    vi.advanceTimersByTime(25)
  }
}
