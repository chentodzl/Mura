import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { advanceTime, FakeAudioContext } from '../test/fakeAudio'
import { BEAT_ONE_HZ, CLICK_FADE_IN_SECONDS, CLICK_HZ, Metronome, type AudioContextLike, type Beat } from './metronome'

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

  it('plays beat 1 of each bar higher than the other beats', () => {
    const metronome = makeMetronome(120)
    metronome.setBeatsPerBar(3)
    metronome.start()
    advanceTime(context, 2.9) // six beats: two bars of 3
    const bar = [BEAT_ONE_HZ, CLICK_HZ, CLICK_HZ]
    expect(context.clicks.map((click) => click.hz)).toEqual([...bar, ...bar])
  })

  it('fades each click in over a few milliseconds instead of starting it suddenly', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    // outputs[0] carries the whole run; outputs[1] is the first click's own volume
    const { gain } = context.outputs[1] as unknown as {
      gain: Record<string, ReturnType<typeof vi.fn>>
    }
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0, 0.05)
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 0.05 + CLICK_FADE_IN_SECONDS)
    expect(CLICK_FADE_IN_SECONDS).toBeGreaterThanOrEqual(0.002)
    expect(CLICK_FADE_IN_SECONDS).toBeLessThanOrEqual(0.005)
  })

  it('counts in for the chosen bars, then keeps going', () => {
    const metronome = makeMetronome(120)
    const beats: Beat[] = []
    metronome.setBeatsPerBar(4)
    metronome.start({ countInBars: 1, onBeat: (beat) => beats.push(beat) })
    advanceTime(context, 2.9) // six beats

    expect(beats).toEqual([
      { beatInBar: 1, countingIn: true },
      { beatInBar: 2, countingIn: true },
      { beatInBar: 3, countingIn: true },
      { beatInBar: 4, countingIn: true },
      { beatInBar: 1, countingIn: false },
      { beatInBar: 2, countingIn: false },
    ])
  })

  it('counts in for two bars', () => {
    const metronome = makeMetronome(120)
    const beats: Beat[] = []
    metronome.setBeatsPerBar(3)
    metronome.start({ countInBars: 2, onBeat: (beat) => beats.push(beat) })
    advanceTime(context, 3.6) // seven beats

    expect(beats.filter((beat) => beat.countingIn)).toHaveLength(6)
    expect(beats[6]).toEqual({ beatInBar: 1, countingIn: false })
  })

  it('starts the music straight away with no count-in', () => {
    const metronome = makeMetronome(120)
    const beats: Beat[] = []
    metronome.start({ countInBars: 0, onBeat: (beat) => beats.push(beat) })
    advanceTime(context, 0.1)
    expect(beats).toEqual([{ beatInBar: 1, countingIn: false }])
  })

  it('shows each beat only once its click is heard', () => {
    const metronome = makeMetronome(60)
    const beats: Beat[] = []
    metronome.start({ onBeat: (beat) => beats.push(beat) })
    // The first click is booked at 0.05 s but hasn't played yet
    expect(beats).toHaveLength(0)
    advanceTime(context, 0.05)
    expect(beats).toHaveLength(1)
  })

  it('stops reporting beats after Stop, and starts counting from beat 1 again', () => {
    const metronome = makeMetronome(120)
    const beats: Beat[] = []
    metronome.start({ onBeat: (beat) => beats.push(beat) })
    advanceTime(context, 1.2)
    metronome.stop()
    const shown = beats.length
    advanceTime(context, 1)
    expect(beats).toHaveLength(shown)

    metronome.start({ onBeat: (beat) => beats.push(beat) })
    advanceTime(context, 0.1)
    expect(beats[shown]).toEqual({ beatInBar: 1, countingIn: false })
  })

  it('keeps its place in the bar after skipping missed beats', () => {
    const metronome = makeMetronome(120)
    const beats: Beat[] = []
    metronome.setBeatsPerBar(4)
    metronome.start({ onBeat: (beat) => beats.push(beat) })
    advanceTime(context, 0.1) // beat 1 at 0.05 s
    // Paused for 1 s: the beats at 0.55 and 1.05 s are skipped, the next is at 1.55 s
    context.currentTime += 1
    vi.advanceTimersByTime(25)
    advanceTime(context, 0.5)
    expect(beats.at(-1)).toEqual({ beatInBar: 4, countingIn: false })
  })

  it('stays silent during the get-ready pause, then clicks on the same exact clock', () => {
    const metronome = makeMetronome(120)
    metronome.start({ getReadySeconds: 3 })
    advanceTime(context, 2.9)
    expect(context.clicks).toHaveLength(0)

    advanceTime(context, 1)
    expect(context.clickTimes[0]).toBeCloseTo(3.05)
    expect(gaps(context.clickTimes)).toEqual([0.5])
  })

  it('counts down the pause once a second: 3, 2, 1', () => {
    const metronome = makeMetronome(120)
    const shown: number[] = []
    metronome.start({ getReadySeconds: 3, onGetReady: (left) => shown.push(left) })

    advanceTime(context, 0.1)
    expect(shown).toEqual([3])
    advanceTime(context, 1)
    expect(shown).toEqual([3, 2])
    advanceTime(context, 1)
    expect(shown).toEqual([3, 2, 1])
    advanceTime(context, 2)
    expect(shown).toEqual([3, 2, 1])
  })

  it('starts the count-in right after the pause', () => {
    const metronome = makeMetronome(120)
    const beats: Beat[] = []
    metronome.setBeatsPerBar(4)
    metronome.start({ getReadySeconds: 3, countInBars: 1, onBeat: (beat) => beats.push(beat) })
    advanceTime(context, 3.1)
    expect(beats).toEqual([{ beatInBar: 1, countingIn: true }])
  })

  it('stays silent if stopped during the pause', () => {
    const metronome = makeMetronome(120)
    const shown: number[] = []
    metronome.start({ getReadySeconds: 3, onGetReady: (left) => shown.push(left) })
    advanceTime(context, 1.5)
    metronome.stop()
    advanceTime(context, 4)
    expect(context.clicks).toHaveLength(0)
    expect(shown).toEqual([3, 2])
  })

  it('closes the audio when disposed', () => {
    const metronome = makeMetronome(120)
    metronome.start()
    metronome.dispose()
    expect(metronome.running).toBe(false)
    expect(context.close).toHaveBeenCalled()
  })
  it('says when the music starts, after the pause and the count-in', () => {
    const metronome = makeMetronome(120)
    metronome.setBeatsPerBar(3)
    // 0.05 s start gap + 2 s pause + 2 bars of 3 beats at 0.5 s
    expect(metronome.start({ getReadySeconds: 2, countInBars: 2 })).toBeCloseTo(5.05)
  })

  it('says the music starts on the first click when there is no count-in', () => {
    const metronome = makeMetronome(120)
    expect(metronome.start()).toBeCloseTo(0.05)
  })
})
