import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { advanceTime, FakeAudioContext } from '../test/fakeAudio'
import { Metronome, type AudioContextLike } from './metronome'

let context: FakeAudioContext

function makeMetronome(tempo: number) {
  context = new FakeAudioContext()
  return new Metronome(tempo, () => context as unknown as AudioContextLike)
}

// Gaps between clicks, rounded to the millisecond
function gaps(times: number[]) {
  return times.slice(1).map((time, i) => Math.round((time - times[i]) * 1000) / 1000)
}

describe('Metronome', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts audio on Start, then clicks right away', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    expect(metronome.running).toBe(true)
    expect(context.resume).toHaveBeenCalled()
    expect(context.clickTimes[0]).toBeCloseTo(0.05)
  })

  it('clicks every half second at 120 BPM', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    advanceTime(context, 2)
    expect(context.clickTimes).toHaveLength(5)
    expect(gaps(context.clickTimes)).toEqual([0.5, 0.5, 0.5, 0.5])
  })

  it('clicks every second at 60 BPM', () => {
    const metronome = makeMetronome(60)
    metronome.start()
    advanceTime(context, 3)
    expect(gaps(context.clickTimes)).toEqual([1, 1, 1])
  })

  it('uses a new tempo from the next click', () => {
    const metronome = makeMetronome(60)
    metronome.start()
    advanceTime(context, 0.5) // the first click (0.05 s) has played, the next is due at 1.05 s
    metronome.setTempo(120)
    advanceTime(context, 1.5)
    expect(gaps(context.clickTimes)).toEqual([1, 0.5, 0.5])
  })

  it('stops clicking on Stop and silences clicks already booked', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    const output = context.outputs[0]
    metronome.stop()
    const clicks = context.clickTimes.length

    advanceTime(context, 2)
    expect(metronome.running).toBe(false)
    expect(context.clickTimes).toHaveLength(clicks)
    expect(output.disconnect).toHaveBeenCalled()
  })

  it("doesn't double the clicks if Start is pressed twice", () => {
    const metronome = makeMetronome(120)
    metronome.start()
    metronome.start()
    advanceTime(context, 2)
    expect(gaps(context.clickTimes)).toEqual([0.5, 0.5, 0.5, 0.5])
  })

  it('can start again after stopping', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    metronome.stop()
    metronome.start()
    advanceTime(context, 1)
    expect(metronome.running).toBe(true)
    expect(context.clickTimes.length).toBeGreaterThan(1)
  })

  it('skips missed beats after the page was paused, instead of playing them all at once', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    // The page is paused for 10 seconds: the audio clock moves, the timer doesn't
    context.currentTime += 10
    vi.advanceTimersByTime(25)

    const late = context.clickTimes.slice(1)
    expect(late).toHaveLength(1)
    expect(late[0]).toBeGreaterThanOrEqual(10)
    // Still on the same beat grid: 0.05 s plus whole half-seconds
    expect(((late[0] - 0.05) / 0.5) % 1).toBeCloseTo(0)
  })

  it('keeps an impossible tempo inside the range', () => {
    const metronome = makeMetronome(1000)
    metronome.start()
    advanceTime(context, 1)
    expect(gaps(context.clickTimes)[0]).toBe(0.25) // 240 BPM
  })

  it('closes the audio when disposed', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    metronome.dispose()
    expect(metronome.running).toBe(false)
    expect(context.close).toHaveBeenCalled()
  })
})
