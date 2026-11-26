import { clampTempo, DEFAULT_TEMPO, secondsPerBeat } from './tempo'

// The parts of the browser's AudioContext the metronome uses, so tests can pass a fake
export type AudioContextLike = Pick<
  AudioContext,
  'currentTime' | 'destination' | 'createOscillator' | 'createGain' | 'resume' | 'close'
>

// One beat, reported to the screen as it plays
export type Beat = {
  beatInBar: number // 1 for the first beat of a bar
  countingIn: boolean // true during the count-in, false once the music has started
}

export type StartOptions = {
  // Whole seconds of silence before the first click, to bring the instrument up (0 = none)
  getReadySeconds?: number
  countInBars?: number // bars of clicks before the music starts (0 = none)
  onGetReady?: (secondsLeft: number) => void // once a second during the pause: 3, 2, 1
  onBeat?: (beat: Beat) => void
}

// How it keeps exact time: a plain JavaScript timer can run late by tens of
// milliseconds (for example while the sheet music is drawing), which you can
// hear. So the timer only wakes up every 25 ms and books the clicks for the next
// 100 ms on Web Audio's own clock, which plays each one exactly on time.
const WAKE_EVERY_MS = 25
const BOOK_AHEAD_SECONDS = 0.1
// A short gap before the first click, so it isn't cut off while audio starts
const START_DELAY_SECONDS = 0.05

// Short, high clicks. High so they can be told apart from an alto sax later,
// when the microphone is listening (see PLAN.md). Beat 1 of each bar is higher
// and louder, so you can hear where each bar starts.
export const CLICK_HZ = 2500
export const BEAT_ONE_HZ = 3500
const CLICK_VOLUME = 0.6
const BEAT_ONE_VOLUME = 1
export const CLICK_SECONDS = 0.03
// A soft start instead of an instant one. An instant start makes a "tick" that
// spreads over every frequency, which the microphone could mistake for a note
// starting. A 3 ms fade-in still sounds like a click but keeps its sound up high,
// where it can be filtered out of the player's notes.
export const CLICK_FADE_IN_SECONDS = 0.003

// Something to show on screen at a set time on the audio clock
type ScreenUpdate = { time: number; show: () => void }

export class Metronome {
  private context: AudioContextLike | undefined
  // Every click of one run goes through this, so Stop can silence clicks already booked
  private output: GainNode | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private nextClickTime = 0
  private tempo: number
  private readonly createContext: () => AudioContextLike

  private beatsPerBar = 4
  private beatCount = 0 // beats booked since Start
  private countInBeats = 0
  private musicStartTime = 0
  private onBeat: ((beat: Beat) => void) | undefined
  // Updates booked but not shown yet, in time order
  private screenUpdates: ScreenUpdate[] = []

  constructor(
    tempo = DEFAULT_TEMPO,
    createContext: () => AudioContextLike = () => new AudioContext(),
  ) {
    this.tempo = clampTempo(tempo)
    this.createContext = createContext
  }

  get running(): boolean {
    return this.timer !== undefined
  }

  // Takes effect from the next click, so changing tempo mid-run doesn't skip a beat
  setTempo(bpm: number): void {
    this.tempo = clampTempo(bpm)
  }

  // From the time signature. Takes effect on the next Start.
  setBeatsPerBar(beats: number): void {
    this.beatsPerBar = Number.isInteger(beats) && beats > 0 ? beats : 4
  }

  // Call from a tap or click: browsers (Safari especially) only allow sound after one.
  // Returns when the music starts (the first beat after the count-in), on the
  // audio clock, so a recording can be lined up with the beats.
  start({ getReadySeconds = 0, countInBars = 0, onGetReady, onBeat }: StartOptions = {}): number {
    if (this.running) return this.musicStartTime
    this.context ??= this.createContext()
    void this.context.resume()

    this.output = this.context.createGain()
    this.output.connect(this.context.destination)
    this.beatCount = 0
    this.countInBeats = Math.max(0, Math.floor(countInBars)) * this.beatsPerBar
    this.onBeat = onBeat
    this.screenUpdates = []

    // The pause is silent: it only pushes the first click later, on the same exact clock
    const startTime = this.context.currentTime + START_DELAY_SECONDS
    const pause = Math.max(0, Math.floor(getReadySeconds))
    for (let second = 0; second < pause; second++) {
      const secondsLeft = pause - second
      this.screenUpdates.push({ time: startTime + second, show: () => onGetReady?.(secondsLeft) })
    }
    this.nextClickTime = startTime + pause
    this.musicStartTime = this.nextClickTime + this.countInBeats * secondsPerBeat(this.tempo)
    this.tick()
    this.timer = setInterval(() => this.tick(), WAKE_EVERY_MS)
    return this.musicStartTime
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
    this.output?.disconnect()
    this.output = undefined
    this.screenUpdates = []
    this.onBeat = undefined
  }

  // Stops and lets the browser free the audio hardware (when the sheet closes)
  dispose(): void {
    this.stop()
    void this.context?.close()
    this.context = undefined
  }

  private tick(): void {
    const context = this.context
    if (!context) return
    this.bookClicks(context)
    this.showScreenUpdates(context.currentTime)
  }

  private bookClicks(context: AudioContextLike): void {
    const now = context.currentTime
    const beatLength = secondsPerBeat(this.tempo)

    // If the page was paused (a hidden tab, a sleeping iPad), skip the beats it
    // missed instead of playing them all at once, and stay on the same beat grid
    while (this.nextClickTime < now) {
      this.nextClickTime += beatLength
      this.beatCount++
    }

    while (this.nextClickTime < now + BOOK_AHEAD_SECONDS) {
      const time = this.nextClickTime
      const beat: Beat = {
        beatInBar: (this.beatCount % this.beatsPerBar) + 1,
        countingIn: this.beatCount < this.countInBeats,
      }
      this.playClick(context, time, beat.beatInBar === 1)
      const onBeat = this.onBeat
      this.screenUpdates.push({ time, show: () => onBeat?.(beat) })
      this.nextClickTime += beatLength
      this.beatCount++
    }
  }

  // Updates the screen once each moment arrives, so it matches what you hear (within 25 ms)
  private showScreenUpdates(now: number): void {
    while (this.screenUpdates.length > 0 && this.screenUpdates[0].time <= now) {
      this.screenUpdates.shift()!.show()
    }
  }

  private playClick(context: AudioContextLike, time: number, beatOne: boolean): void {
    if (!this.output) return
    const tone = context.createOscillator()
    tone.frequency.value = beatOne ? BEAT_ONE_HZ : CLICK_HZ

    // Fades in very fast, then out fast, which sounds like a click rather than a beep
    const volume = context.createGain()
    volume.gain.setValueAtTime(0, time)
    volume.gain.linearRampToValueAtTime(
      beatOne ? BEAT_ONE_VOLUME : CLICK_VOLUME,
      time + CLICK_FADE_IN_SECONDS,
    )
    volume.gain.exponentialRampToValueAtTime(0.001, time + CLICK_SECONDS)

    tone.connect(volume).connect(this.output)
    tone.start(time)
    tone.stop(time + CLICK_SECONDS)
  }
}
