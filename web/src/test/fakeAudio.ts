import { vi } from 'vitest'

// A stand-in for the browser's AudioContext, which the test page doesn't have.
// It makes no sound: it records when each click was booked to play, and lets
// tests move its clock forward with `currentTime`.
export class FakeAudioContext {
  static last: FakeAudioContext | undefined

  currentTime = 0
  sampleRate = 48000
  destination = { name: 'speakers' }
  // Each click booked to play: when, and how high (Hz)
  clicks: { time: number; hz: number }[] = []
  outputs: { disconnect: ReturnType<typeof vi.fn> }[] = []
  resume = vi.fn(async () => {})
  close = vi.fn(async () => {})
  audioWorklet = { addModule: vi.fn(async (_url: string) => {}) }
  // What the fake microphone hears, as one level for every sample (0 = silent)
  micSample = 0
  // The microphone joined to the audio clock (null until the recorder starts)
  micSource: { stream: unknown; disconnect: ReturnType<typeof vi.fn> } | null = null

  constructor() {
    FakeAudioContext.last = this
  }

  get clickTimes() {
    return this.clicks.map((click) => click.time)
  }

  createOscillator() {
    const frequency = { value: 0 }
    return {
      frequency,
      connect: (node: unknown) => node,
      start: (time: number) => this.clicks.push({ time, hz: frequency.value }),
      stop: vi.fn(),
    }
  }

  createMediaStreamSource(stream: unknown) {
    const source = { stream, connect: (node: unknown) => node, disconnect: vi.fn() }
    this.micSource = source
    return source
  }

  // Every analyser made, in order: the loudness one, then the pitch one
  analysers: { fftSize: number }[] = []
  // Every filter made, so tests can check how they're set
  filters: {
    type: string
    frequency: { value: number }
    Q: { value: number }
    disconnect: ReturnType<typeof vi.fn>
  }[] = []
  // What the pitch analyser hears, if set (otherwise the same as micSample)
  pitchSound: ((length: number) => Float32Array) | null = null

  createAnalyser() {
    const analyser = {
      fftSize: 2048,
      getFloatTimeDomainData: (buffer: Float32Array) => {
        const isPitch = this.analysers.indexOf(analyser) === 1
        if (isPitch && this.pitchSound) buffer.set(this.pitchSound(buffer.length))
        else buffer.fill(this.micSample)
      },
      connect: (node: unknown) => node,
      disconnect: vi.fn(),
    }
    this.analysers.push(analyser)
    return analyser
  }

  createBiquadFilter() {
    const filter = {
      type: '',
      frequency: { value: 0 },
      Q: { value: 1 },
      connect: (node: unknown) => node,
      disconnect: vi.fn(),
    }
    this.filters.push(filter)
    return filter
  }

  createGain() {
    const gain = {
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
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

// A stand-in for the browser's AudioWorkletNode, which runs capture-processor.js.
// Tests play the part of the audio thread with `send`.
export class FakeWorkletNode {
  static last: FakeWorkletNode | undefined

  port = { onmessage: null as ((event: { data: unknown }) => void) | null }
  disconnect = vi.fn()
  readonly name: string

  constructor(_context: unknown, name: string) {
    this.name = name
    FakeWorkletNode.last = this
  }

  connect(node: unknown) {
    return node
  }

  // A batch of microphone sound, first heard at this audio-clock frame
  send(frame: number, samples: number[]) {
    this.port.onmessage?.({ data: { frame, samples: Float32Array.from(samples) } })
  }
}

// A stand-in for a microphone stream, so tests can check it was turned off
export function fakeMicStream() {
  const track = { stop: vi.fn() }
  return { track, stream: { getTracks: () => [track] } as unknown as MediaStream }
}

// Stubs the browser's microphone: says yes with a fake stream, or fails with an error name
export function stubMicrophone(answer: 'allow' | string = 'allow') {
  const { track, stream } = fakeMicStream()
  const getUserMedia = vi.fn(async () => {
    if (answer === 'allow') return stream
    throw new DOMException('No', answer)
  })
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } })
  vi.stubGlobal('AudioWorkletNode', FakeWorkletNode)
  return { getUserMedia, track, stream }
}

// The test page can't make file links (blob: URLs) or play sound, so these stand in
export function stubTakeFiles() {
  let made = 0
  const createObjectURL = vi.fn((_blob: Blob) => `blob:take-${++made}`)
  const revokeObjectURL = vi.fn()
  Object.assign(URL, { createObjectURL, revokeObjectURL })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('pause'))
  })
  return { createObjectURL, revokeObjectURL }
}
