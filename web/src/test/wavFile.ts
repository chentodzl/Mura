// Reads a 16-bit PCM WAV file (like Mura's own saved takes) into a recording, for
// tests on real playing. Several channels are mixed into one.

import type { Recording } from '../recording/recorder'

export function readWav(bytes: Uint8Array, startTime = 0): Recording {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file')
  let channels = 1
  let sampleRate = 0
  let at = 12
  while (at + 8 <= bytes.length) {
    const size = view.getUint32(at + 4, true)
    const body = at + 8
    if (tag(at) === 'fmt ') {
      if (view.getUint16(body, true) !== 1 || view.getUint16(body + 14, true) !== 16) {
        throw new Error('Only 16-bit PCM WAV files can be read')
      }
      channels = view.getUint16(body + 2, true)
      sampleRate = view.getUint32(body + 4, true)
    } else if (tag(at) === 'data') {
      const count = Math.floor(Math.min(size, bytes.length - body) / 2 / channels)
      const samples = new Float32Array(count)
      for (let i = 0; i < count; i++) {
        let sum = 0
        for (let c = 0; c < channels; c++) sum += view.getInt16(body + (i * channels + c) * 2, true)
        samples[i] = sum / channels / 32768
      }
      return { sampleRate, startTime, samples }
    }
    at = body + size + (size % 2) // chunks are padded to an even length
  }
  throw new Error('No sound found in this WAV file')
}
