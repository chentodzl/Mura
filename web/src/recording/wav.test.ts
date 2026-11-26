import { describe, expect, it } from 'vitest'
import { encodeWav, formatDuration, sheetNameOf, takeFileName } from './wav'

async function bytesOf(blob: Blob) {
  return new DataView(await blob.arrayBuffer())
}

function textAt(view: DataView, at: number, length: number) {
  return String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(at + i)))
}

describe('encodeWav', () => {
  it('writes a standard 16-bit mono WAV header', async () => {
    const blob = encodeWav(new Float32Array(100), 48000)
    const view = await bytesOf(blob)
    expect(blob.type).toBe('audio/wav')
    expect(textAt(view, 0, 4)).toBe('RIFF')
    expect(textAt(view, 8, 4)).toBe('WAVE')
    expect(view.getUint16(20, true)).toBe(1) // not compressed
    expect(view.getUint16(22, true)).toBe(1) // mono
    expect(view.getUint32(24, true)).toBe(48000)
    expect(view.getUint16(34, true)).toBe(16)
    expect(textAt(view, 36, 4)).toBe('data')
    expect(view.getUint32(40, true)).toBe(200)
  })

  it('is 44 bytes of header plus 2 bytes a sample: about 5.5 MB a minute', () => {
    expect(encodeWav(new Float32Array(48000), 48000).size).toBe(44 + 96000)
    const minute = 48000 * 60 * 2 + 44
    expect(minute / 1024 / 1024).toBeCloseTo(5.5, 1)
  })

  it('stores the sound, holding anything too loud at full volume', async () => {
    const view = await bytesOf(encodeWav(Float32Array.from([0, 0.5, -0.5, 1, -1, 1.7, -3]), 48000))
    const samples = Array.from({ length: 7 }, (_, i) => view.getInt16(44 + i * 2, true))
    expect(samples).toEqual([0, 16384, -16384, 32767, -32767, 32767, -32767])
  })
})

describe('sheetNameOf', () => {
  it("uses the imported file's name without its ending", () => {
    expect(sheetNameOf('Hw1 Scales - long file name test.musicxml')).toBe('Hw1 Scales - long file name test')
    expect(sheetNameOf('Hw1 Scales.mxl')).toBe('Hw1 Scales')
  })

  it('only drops the last ending', () => {
    expect(sheetNameOf('Sonata Op. 12.mxl')).toBe('Sonata Op. 12')
  })
})

describe('takeFileName', () => {
  it('names the take: sheet name, month day, 24-hour time', () => {
    expect(takeFileName('Hw1 Scales', new Date(2026, 10, 26, 15, 30))).toBe('Hw1 Scales, Nov 26 15.30.wav')
  })

  it('writes hours and minutes with two digits each', () => {
    expect(takeFileName('Etude', new Date(2026, 0, 5, 9, 5))).toBe('Etude, Jan 5 09.05.wav')
    expect(takeFileName('Etude', new Date(2026, 0, 5, 0, 0))).toBe('Etude, Jan 5 00.00.wav')
  })

  it('keeps dots in a name, like Op. 12', () => {
    expect(takeFileName('Sonata Op. 12', new Date(2026, 10, 26, 15, 30))).toBe(
      'Sonata Op. 12, Nov 26 15.30.wav',
    )
  })

  it('leaves out characters that some devices refuse in file names', () => {
    expect(takeFileName('Song: Part 1/2', new Date(2026, 10, 26, 15, 30))).toBe(
      'Song- Part 1-2, Nov 26 15.30.wav',
    )
  })

  it('still has a name when the sheet has none', () => {
    expect(takeFileName('  ', new Date(2026, 10, 26, 15, 30))).toBe('Murora, Nov 26 15.30.wav')
  })
})

describe('formatDuration', () => {
  it('shows minutes and seconds', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(42.4)).toBe('0:42')
    expect(formatDuration(185)).toBe('3:05')
  })
})
