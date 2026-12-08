import { describe, expect, it } from 'vitest'
import { encodeWav } from '../recording/wav'
import { readWav } from './wavFile'

async function bytes(blob: Blob) {
  return new Uint8Array(await blob.arrayBuffer())
}

describe('readWav', () => {
  it('reads back a take saved by Mura', async () => {
    const samples = Float32Array.from([0, 0.5, -0.5, 0.25, -1])
    const take = readWav(await bytes(encodeWav(samples, 22050)), 3)
    expect(take.sampleRate).toBe(22050)
    expect(take.startTime).toBe(3)
    Array.from(take.samples).forEach((sample, i) => expect(sample).toBeCloseTo(samples[i], 3))
  })

  it('refuses a file that isn’t a WAV', () => {
    expect(() => readWav(new TextEncoder().encode('not a wav file at all'))).toThrow('Not a WAV file')
  })
})
