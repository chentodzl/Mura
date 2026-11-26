// Runs on the browser's audio thread and copies the microphone's sound to the page.
// It's plain JavaScript in public/ because audio worklets are loaded by URL, on
// their own, apart from the rest of the app.
//
// Each batch carries the audio-clock frame its first sample was heard at. The
// metronome books its clicks on that same clock, so the page can line up every
// sound the player makes with every click.

// About 21 ms at 48 kHz: often enough to keep up, rarely enough not to flood the page
const BATCH_FRAMES = 1024
// The audio thread works in blocks of 128 samples
const SILENCE = new Float32Array(128)

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.batch = new Float32Array(BATCH_FRAMES)
    this.filled = 0
    this.batchStartFrame = 0
  }

  process(inputs) {
    // The first channel is enough: a sax is one sound, and phones record in mono.
    // While the mic is still warming up there's no sound at all. Record that as
    // silence rather than skipping it, so every sample stays on its true frame.
    const samples = inputs[0]?.[0] ?? SILENCE

    for (let i = 0; i < samples.length; i++) {
      if (this.filled === 0) this.batchStartFrame = currentFrame + i
      this.batch[this.filled++] = samples[i]
      if (this.filled === BATCH_FRAMES) {
        this.port.postMessage({ frame: this.batchStartFrame, samples: this.batch }, [this.batch.buffer])
        this.batch = new Float32Array(BATCH_FRAMES)
        this.filled = 0
      }
    }
    // Writes nothing to its output, so nothing from the mic reaches the speakers
    return true
  }
}

registerProcessor('capture-processor', CaptureProcessor)
