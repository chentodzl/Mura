import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BEAT_ONE_HZ, CLICK_HZ } from '../metronome/metronome'
import { FakeAudioContext, fakeMicStream, FakeWorkletNode } from '../test/fakeAudio'
import {
  CAPTURE_PROCESSOR_URL,
  joinBatches,
  PITCH_FILTER_HZ,
  PITCH_FILTER_STAGES,
  PITCH_SLICE_LENGTH,
  Recorder,
} from './recorder'

let context: FakeAudioContext

function startRecorder(stream = fakeMicStream().stream) {
  return Recorder.start(context as unknown as AudioContext, stream)
}

describe('Recorder', () => {
  beforeEach(() => {
    context = new FakeAudioContext()
    vi.stubGlobal('AudioWorkletNode', FakeWorkletNode)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads the capture step and listens to the microphone', async () => {
    const { stream } = fakeMicStream()
    await startRecorder(stream)
    expect(context.audioWorklet.addModule).toHaveBeenCalledWith(CAPTURE_PROCESSOR_URL)
    expect(FakeWorkletNode.last?.name).toBe('capture-processor')
    expect(context.micSource?.stream).toBe(stream)
  })

  it('loads the capture step only once per audio clock', async () => {
    ;(await startRecorder()).stop()
    await startRecorder()
    expect(context.audioWorklet.addModule).toHaveBeenCalledTimes(1)
  })

  it('tries loading again if it failed the first time', async () => {
    context.audioWorklet.addModule.mockRejectedValueOnce(new Error('offline'))
    await expect(startRecorder()).rejects.toThrow('offline')
    await startRecorder()
    expect(context.audioWorklet.addModule).toHaveBeenCalledTimes(2)
  })

  it('joins the batches into one recording, timed on the audio clock', async () => {
    const recorder = await startRecorder()
    // 48,000 samples a second: frame 96,000 is 2 seconds in
    FakeWorkletNode.last!.send(96000, [0.1, 0.2])
    FakeWorkletNode.last!.send(96002, [0.3])
    const recording = recorder.stop()

    expect(recording.sampleRate).toBe(48000)
    expect(recording.startTime).toBe(2)
    expect(Array.from(recording.samples)).toEqual([
      Math.fround(0.1),
      Math.fround(0.2),
      Math.fround(0.3),
    ])
  })

  it('frees the microphone on Stop, and ignores sound that arrives late', async () => {
    const { track, stream } = fakeMicStream()
    const recorder = await startRecorder(stream)
    const capture = FakeWorkletNode.last!
    capture.send(0, [0.5])
    recorder.stop()
    capture.send(1, [0.9])

    expect(track.stop).toHaveBeenCalled()
    expect(context.micSource?.disconnect).toHaveBeenCalled()
    expect(capture.disconnect).toHaveBeenCalled()
    expect(recorder.stop().samples).toHaveLength(1)
  })

  it('reports silence as 0 and loud sound as 1', async () => {
    const recorder = await startRecorder()
    context.micSample = 0
    expect(recorder.level()).toBe(0)
    context.micSample = 1 // as loud as the mic goes (0 dB)
    expect(recorder.level()).toBe(1)
    context.micSample = 0.001 // -60 dB, too quiet to show
    expect(recorder.level()).toBeCloseTo(0)
    context.micSample = 0.0316 // about -30 dB, halfway
    expect(recorder.level()).toBeCloseTo(0.5, 1)
  })

  it('filters the clicks out of the sound used for pitch: flat low-pass filters', async () => {
    await startRecorder()
    const lowpasses = context.filters.filter((filter) => filter.type === 'lowpass')
    expect(lowpasses).toHaveLength(PITCH_FILTER_STAGES)
    for (const filter of lowpasses) {
      expect(filter.frequency.value).toBe(PITCH_FILTER_HZ)
      expect(filter.Q.value).toBeCloseTo(-3.01)
    }
    expect(PITCH_FILTER_HZ).toBeLessThan(CLICK_HZ)
    expect(PITCH_FILTER_HZ).toBeGreaterThan(1400) // the top altissimo note
  })

  it('then a notch right at each click pitch', async () => {
    await startRecorder()
    const notches = context.filters.filter((filter) => filter.type === 'notch')
    expect(notches.map((notch) => notch.frequency.value)).toEqual([CLICK_HZ, BEAT_ONE_HZ])
    for (const notch of notches) expect(notch.Q.value).toBe(1)
  })

  it('gives the latest slice of filtered sound for pitch', async () => {
    const recorder = await startRecorder()
    context.pitchSound = (length) => new Float32Array(length).fill(0.25)
    const slice = recorder.pitchSound()
    expect(slice).toHaveLength(PITCH_SLICE_LENGTH)
    expect(slice[0]).toBe(0.25)
  })

  it('takes the filters apart on Stop', async () => {
    const recorder = await startRecorder()
    recorder.stop()
    for (const filter of context.filters) expect(filter.disconnect).toHaveBeenCalled()
  })

  it('reports 0 once stopped', async () => {
    const recorder = await startRecorder()
    context.micSample = 1
    recorder.stop()
    expect(recorder.level()).toBe(0)
  })
})

describe('joinBatches', () => {
  it('leaves silence where a batch went missing, so later sound stays in time', () => {
    const recording = joinBatches(
      [
        { frame: 100, samples: Float32Array.from([1, 1]) },
        { frame: 104, samples: Float32Array.from([2]) }, // frames 102 and 103 never arrived
      ],
      48000,
    )
    expect(Array.from(recording.samples)).toEqual([1, 1, 0, 0, 2])
    expect(recording.startTime).toBe(100 / 48000)
  })

  it('gives an empty recording when nothing was heard', () => {
    const recording = joinBatches([], 44100)
    expect(recording.samples).toHaveLength(0)
    expect(recording.startTime).toBe(0)
  })
})
