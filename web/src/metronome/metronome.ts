import { clampTempo, DEFAULT_TEMPO, secondsPerBeat } from './tempo'

// The parts of the browser's AudioContext the metronome uses, so tests can pass a fake
export type AudioContextLike = Pick<
  AudioContext,
  'currentTime' | 'destination' | 'createOscillator' | 'createGain' | 'resume' | 'close'
>

// How it keeps exact time: a plain JavaScript timer can run late by tens of
// milliseconds (for example while the sheet music is drawing), which you can
// hear. So the timer only wakes up every 25 ms and books the clicks for the next
// 100 ms on Web Audio's own clock, which plays each one exactly on time.
const WAKE_EVERY_MS = 25
const BOOK_AHEAD_SECONDS = 0.1
// A short gap before the first click, so it isn't cut off while audio starts
const START_DELAY_SECONDS = 0.05

// A short, high click. High so it can be told apart from an alto sax later,
// when the microphone is listening (see PLAN.md).
export const CLICK_HZ = 2500
const CLICK_SECONDS = 0.03

export class Metronome {
  private context: AudioContextLike | undefined
  // Every click of one run goes through this, so Stop can silence clicks already booked
  private output: GainNode | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private nextClickTime = 0
  private tempo: number
  private readonly createContext: () => AudioContextLike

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

  // Call from a tap or click: browsers (Safari especially) only allow sound after one
  start(): void {
    if (this.running) return
    this.context ??= this.createContext()
    void this.context.resume()

    this.output = this.context.createGain()
    this.output.connect(this.context.destination)
    this.nextClickTime = this.context.currentTime + START_DELAY_SECONDS
    this.bookClicks()
    this.timer = setInterval(() => this.bookClicks(), WAKE_EVERY_MS)
  }

  stop(): void {
    clearInterval(this.timer)
    this.timer = undefined
    this.output?.disconnect()
    this.output = undefined
  }

  // Stops and lets the browser free the audio hardware (when the sheet closes)
  dispose(): void {
    this.stop()
    void this.context?.close()
    this.context = undefined
  }

  private bookClicks(): void {
    const context = this.context
    if (!context) return
    const now = context.currentTime
    const beat = secondsPerBeat(this.tempo)

    // If the page was paused (a hidden tab, a sleeping iPad), skip the beats it
    // missed instead of playing them all at once, and stay on the same beat grid
    while (this.nextClickTime < now) this.nextClickTime += beat

    while (this.nextClickTime < now + BOOK_AHEAD_SECONDS) {
      this.playClick(context, this.nextClickTime)
      this.nextClickTime += beat
    }
  }

  private playClick(context: AudioContextLike, time: number): void {
    if (!this.output) return
    const tone = context.createOscillator()
    tone.frequency.value = CLICK_HZ

    // Starts loud and fades out fast, which sounds like a click rather than a beep
    const volume = context.createGain()
    volume.gain.setValueAtTime(1, time)
    volume.gain.exponentialRampToValueAtTime(0.001, time + CLICK_SECONDS)

    tone.connect(volume).connect(this.output)
    tone.start(time)
    tone.stop(time + CLICK_SECONDS)
  }
}
