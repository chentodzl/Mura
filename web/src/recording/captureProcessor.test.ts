import { beforeAll, describe, expect, it, vi } from 'vitest'

// capture-processor.js runs on the browser's audio thread, which tests don't have.
// These stand in for what that thread gives it.
type Processor = {
  port: { postMessage: ReturnType<typeof vi.fn> }
  process: (inputs: Float32Array[][]) => boolean
}
let Capture: new () => Processor
const audioThread = globalThis as unknown as Record<string, unknown>

beforeAll(async () => {
  audioThread.AudioWorkletProcessor = class {
    port = { postMessage: vi.fn() }
  }
  audioThread.registerProcessor = (name: string, processor: new () => Processor) => {
    if (name === 'capture-processor') Capture = processor
  }
  audioThread.currentFrame = 0
  await import('../../public/capture-processor.js')
})

// The audio thread hands over sound 128 samples at a time
function feed(capture: Processor, startFrame: number, blocks: number) {
  for (let block = 0; block < blocks; block++) {
    audioThread.currentFrame = startFrame + block * 128
    capture.process([[new Float32Array(128).fill(block)]])
  }
}

describe('capture-processor', () => {
  it('sends the sound in batches of 1024 samples, with the frame each starts at', () => {
    const capture = new Capture()
    feed(capture, 4800, 16) // two batches' worth

    const sent = capture.port.postMessage.mock.calls.map(([message]) => message)
    expect(sent).toHaveLength(2)
    expect(sent[0].frame).toBe(4800)
    expect(sent[1].frame).toBe(4800 + 1024)
    expect(sent[0].samples).toHaveLength(1024)
    expect(sent[0].samples[0]).toBe(0)
    expect(sent[1].samples[1023]).toBe(15) // the last sample of the last block
  })

  it('waits until a batch is full before sending', () => {
    const capture = new Capture()
    feed(capture, 0, 7)
    expect(capture.port.postMessage).not.toHaveBeenCalled()
  })

  it('records no input (a mic warming up) as silence, so later sound keeps its true frame', () => {
    const capture = new Capture()
    audioThread.currentFrame = 0
    expect(capture.process([[]])).toBe(true) // an input with no sound yet
    audioThread.currentFrame = 128
    expect(capture.process([])).toBe(true) // no input at all
    feed(capture, 256, 14) // real sound fills the rest of the batch

    const [message] = capture.port.postMessage.mock.calls[0]
    expect(message.frame).toBe(0)
    expect(message.samples[255]).toBe(0) // the silence
    expect(message.samples[256 + 128]).toBe(1) // the second block of sound, where it was heard
  })
})
