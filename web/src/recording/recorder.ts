// Records the microphone on the metronome's audio clock

// One take: the player's sound, and when on the audio clock it started
export type Recording = {
  sampleRate: number // samples per second
  startTime: number // audio-clock seconds of the first sample, the same clock the clicks use
  samples: Float32Array
}

type Batch = { frame: number; samples: Float32Array }

// Served from public/, see capture-processor.js
export const CAPTURE_PROCESSOR_URL = `${import.meta.env.BASE_URL}capture-processor.js`

// Before listening for pitch, the sound above this is filtered out, so the
// metronome clicks (2,500 and 3,500 Hz) don't get read as notes.
// Measured in Chrome with 4 filters: the clicks drop by 27 and 48 dB, normal
// alto notes (up to about 830 Hz) by under 1 dB, and the top altissimo note
// (about 1,400 Hz) by 5 dB, which is still plenty to read its pitch.
export const PITCH_FILTER_HZ = 1800
// Several filters in a row cut much more steeply than one: the clicks are only
// a little above the cut-off, and one filter alone turns them down too little
export const PITCH_FILTER_STAGES = 4
// Web Audio sets this filter's sharpness in decibels: -3 dB is a flat filter
// that doesn't boost the notes just below the cut-off
const FLAT_FILTER_Q_DB = -3.01
// About 21 ms of sound for each pitch reading: long enough for the lowest alto
// note (about 7 ms per wave), short enough to keep up with fast runs
export const PITCH_SLICE_LENGTH = 1024

// A worklet can only be loaded once per audio clock: loading it again fails
const loaded = new WeakMap<object, Promise<void>>()

export class Recorder {
  private batches: Batch[] = []
  private readonly levelBuffer: Float32Array<ArrayBuffer>
  private stopped = false
  private readonly stream: MediaStream
  private readonly source: AudioNode
  private readonly analyser: AnalyserNode
  private readonly capture: AudioWorkletNode
  private readonly pitchBranch: AudioNode[]
  private readonly pitchAnalyser: AnalyserNode
  private readonly pitchSlice: Float32Array<ArrayBuffer>
  readonly sampleRate: number

  private constructor(
    stream: MediaStream,
    source: AudioNode,
    analyser: AnalyserNode,
    capture: AudioWorkletNode,
    pitchBranch: AudioNode[],
    pitchAnalyser: AnalyserNode,
    sampleRate: number,
  ) {
    this.stream = stream
    this.source = source
    this.analyser = analyser
    this.capture = capture
    this.pitchBranch = pitchBranch
    this.pitchAnalyser = pitchAnalyser
    this.pitchSlice = new Float32Array(pitchAnalyser.fftSize)
    this.sampleRate = sampleRate
    this.levelBuffer = new Float32Array(analyser.fftSize)
    capture.port.onmessage = (event: MessageEvent<Batch>) => {
      if (!this.stopped) this.batches.push(event.data)
    }
  }

  // Starts recording straight away. Use the metronome's audio clock, so the
  // recording and the clicks share one timeline.
  static async start(context: AudioContext, stream: MediaStream): Promise<Recorder> {
    let loading = loaded.get(context)
    if (!loading) {
      loading = context.audioWorklet.addModule(CAPTURE_PROCESSOR_URL)
      loaded.set(context, loading)
      // If it didn't load, try again next time
      loading.catch(() => loaded.delete(context))
    }
    await loading

    const source = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = 2048
    const capture = new AudioWorkletNode(context, 'capture-processor')
    // Joined up to the speakers only so every browser keeps it running.
    // The capture step outputs silence, so the player never hears themself.
    source.connect(analyser).connect(capture).connect(context.destination)

    // A second, filtered copy for finding the pitch. The recording keeps the
    // full sound, so later steps can still use the clicks' timing if needed.
    const filters = Array.from({ length: PITCH_FILTER_STAGES }, () => {
      const filter = context.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = PITCH_FILTER_HZ
      filter.Q.value = FLAT_FILTER_Q_DB
      return filter
    })
    const pitchAnalyser = context.createAnalyser()
    pitchAnalyser.fftSize = PITCH_SLICE_LENGTH
    // Silent, and joined to the speakers only so every browser keeps it running
    const mute = context.createGain()
    mute.gain.value = 0
    const branch: AudioNode[] = [...filters, pitchAnalyser, mute]
    let last: AudioNode = source
    for (const node of branch) last = last.connect(node)
    mute.connect(context.destination)

    return new Recorder(stream, source, analyser, capture, branch, pitchAnalyser, context.sampleRate)
  }

  // How loud the microphone is right now, from 0 (silent) to 1 (very loud)
  level(): number {
    if (this.stopped) return 0
    this.analyser.getFloatTimeDomainData(this.levelBuffer)
    let sum = 0
    for (const sample of this.levelBuffer) sum += sample * sample
    const rms = Math.sqrt(sum / this.levelBuffer.length)
    // Decibels feel more even than raw loudness: -60 dB and quieter shows as nothing
    const decibels = 20 * Math.log10(rms || 1e-9)
    return Math.min(1, Math.max(0, (decibels + 60) / 60))
  }

  // The latest ~21 ms of sound, with the clicks filtered out, for finding the pitch
  pitchSound(): Float32Array {
    this.pitchAnalyser.getFloatTimeDomainData(this.pitchSlice)
    return this.pitchSlice
  }

  // Stops recording and frees the microphone (the browser's mic light goes off).
  // The last few milliseconds (under one batch, about 21 ms) aren't included.
  stop(): Recording {
    if (!this.stopped) {
      this.stopped = true
      this.capture.port.onmessage = null
      this.source.disconnect()
      this.analyser.disconnect()
      this.capture.disconnect()
      for (const node of this.pitchBranch) node.disconnect()
      for (const track of this.stream.getTracks()) track.stop()
    }
    return joinBatches(this.batches, this.sampleRate)
  }
}

// Puts each batch at its own frame, so a batch that went missing (a busy
// device) leaves silence in its place instead of pulling later sound early
export function joinBatches(batches: Batch[], sampleRate: number): Recording {
  if (batches.length === 0) return { sampleRate, startTime: 0, samples: new Float32Array(0) }
  const firstFrame = batches[0].frame
  const end = Math.max(...batches.map((batch) => batch.frame + batch.samples.length))
  const samples = new Float32Array(end - firstFrame)
  for (const batch of batches) samples.set(batch.samples, batch.frame - firstFrame)
  return { sampleRate, startTime: firstFrame / sampleRate, samples }
}
