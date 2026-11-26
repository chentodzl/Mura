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
  private readonly sampleRate: number

  private constructor(
    stream: MediaStream,
    source: AudioNode,
    analyser: AnalyserNode,
    capture: AudioWorkletNode,
    sampleRate: number,
  ) {
    this.stream = stream
    this.source = source
    this.analyser = analyser
    this.capture = capture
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
    return new Recorder(stream, source, analyser, capture, context.sampleRate)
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

  // Stops recording and frees the microphone (the browser's mic light goes off).
  // The last few milliseconds (under one batch, about 21 ms) aren't included.
  stop(): Recording {
    if (!this.stopped) {
      this.stopped = true
      this.capture.port.onmessage = null
      this.source.disconnect()
      this.analyser.disconnect()
      this.capture.disconnect()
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
