import { PitchDetector } from 'pitchy'
import { describe, expect, it } from 'vitest'
import { INSTRUMENTS } from './instruments'
import { NoteSmoother, PitchReader } from './pitchReader'

const RATE = 48000
const SLICE = 1024 // about 21 ms, the slice size Mura reads live

// A sax-like tone: strong overtones on top of the main pitch, which is what
// trips up simple pitch finders into naming the wrong octave
function saxLikeTone(hz: number, length = SLICE, startSample = 0) {
  const overtones = [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12]
  const slice = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const t = (startSample + i) / RATE
    slice[i] =
      0.15 * overtones.reduce((sum, level, k) => sum + level * Math.sin(2 * Math.PI * hz * (k + 1) * t), 0)
  }
  return slice
}

function centsBetween(a: number, b: number) {
  return 1200 * Math.log2(a / b)
}

// A little random noise, like a room
function addNoise(slice: Float32Array, level: number, seed = 1) {
  let x = seed
  for (let i = 0; i < slice.length; i++) {
    x = (x * 16807) % 2147483647
    slice[i] += level * ((x / 2147483647) * 2 - 1)
  }
  return slice
}

describe('PitchReader', () => {
  const reader = new PitchReader(SLICE)

  // Every sounding note of the alto, from low B♭ (written) up to high F♯, in semitones
  const altoRange = Array.from({ length: 33 }, (_, i) => 138.59 * 2 ** (i / 12))

  it.each(altoRange.map((hz) => [Math.round(hz * 100) / 100]))(
    'finds %s Hz within 2 cents, in the right octave',
    (hz) => {
      const found = reader.read(saxLikeTone(hz), RATE)
      expect(found).not.toBeNull()
      expect(Math.abs(centsBetween(found!, hz))).toBeLessThan(2)
    },
  )

  it('still finds the note with some room noise', () => {
    const found = reader.read(addNoise(saxLikeTone(466.16), 0.02), RATE)
    expect(Math.abs(centsBetween(found!, 466.16))).toBeLessThan(3)
  })

  it('hears nothing in silence', () => {
    expect(reader.read(new Float32Array(SLICE), RATE)).toBeNull()
  })

  it('hears nothing in plain noise, like breath', () => {
    expect(reader.read(addNoise(new Float32Array(SLICE), 0.3), RATE)).toBeNull()
  })

  it('ignores a metronome click left over above the sax range', () => {
    const click = new Float32Array(SLICE)
    for (let i = 0; i < SLICE; i++) click[i] = 0.3 * Math.sin((2 * Math.PI * 2500 * i) / RATE)
    expect(2500).toBeGreaterThan(INSTRUMENTS.alto.highestHz)
    expect(reader.read(click, RATE)).toBeNull()
  })

  // A fast run: 16th-note triplets at 160 BPM are 62.5 ms each, about 3 slices.
  // Every slice fully inside a note should name that note.
  it('keeps up with 16th-note triplets at 160 BPM', () => {
    const run = [311.13, 349.23, 392.0, 415.3, 466.16, 523.25] // sounding E♭ major scale
    const noteSamples = Math.round(0.0625 * RATE)
    const sound = new Float32Array(run.length * noteSamples)
    run.forEach((hz, n) => sound.set(saxLikeTone(hz, noteSamples, n * noteSamples), n * noteSamples))

    const hop = 240 // a reading every 5 ms
    for (let start = 0; start + SLICE <= sound.length; start += hop) {
      const note = Math.floor(start / noteSamples)
      const insideOneNote = Math.floor((start + SLICE - 1) / noteSamples) === note
      if (!insideOneNote) continue
      const found = reader.read(sound.subarray(start, start + SLICE), RATE)
      expect(Math.abs(centsBetween(found!, run[note]))).toBeLessThan(2)
    }
  })
})

describe('NoteSmoother', () => {
  it('shows the written note for what it hears', () => {
    expect(new NoteSmoother().update(466.16, 0)).toEqual({ name: 'G', cents: 0 })
  })

  it('glides the cents on the same note, instead of flickering', () => {
    const smoother = new NoteSmoother()
    smoother.update(466.16, 0)
    const sharp = 466.16 * 2 ** (20 / 1200)
    const next = smoother.update(sharp, 16)!
    expect(next.cents).toBeGreaterThan(0)
    expect(next.cents).toBeLessThan(20)
    for (let t = 32; t < 500; t += 16) smoother.update(sharp, t)
    expect(smoother.update(sharp, 500)!.cents).toBe(20)
  })

  it('jumps straight to a new note', () => {
    const smoother = new NoteSmoother()
    smoother.update(466.16, 0)
    expect(smoother.update(523.25 * 2 ** (-15 / 1200), 16)).toEqual({ name: 'A', cents: -15 })
  })

  it('holds the note through a short gap, then lets it go', () => {
    const smoother = new NoteSmoother()
    smoother.update(466.16, 0)
    expect(smoother.update(null, 100)?.name).toBe('G')
    expect(smoother.update(null, 200)).toBeNull()
  })
})

describe('tenor sax', () => {
  // Low B♭ on a tenor sounds at about 104 Hz, below the alto's lowest note
  const lowBb = 103.83

  it('reads the tenor’s low B♭, which is out of the alto’s range', () => {
    const found = new PitchReader(SLICE, 'tenor').read(saxLikeTone(lowBb, SLICE * 2).subarray(0, SLICE), RATE)
    expect(Math.abs(centsBetween(found!, lowBb))).toBeLessThan(2)
    expect(new PitchReader(SLICE, 'alto').read(saxLikeTone(lowBb), RATE)).toBeNull()
  })

  it('names the written note: a sounding B♭ is a written C on tenor', () => {
    expect(new NoteSmoother('tenor').update(233.08, 0)).toEqual({ name: 'C', cents: 0 })
    expect(new NoteSmoother('alto').update(233.08, 0)).toEqual({ name: 'G', cents: 0 })
  })
})

describe('low notes with a weak fundamental', () => {
  // How low saxophone notes often reach the mic: the main pitch quiet, the overtone an
  // octave up strong. This is what made a long low F flicker up to the F above.
  function weakFundamental(hz: number) {
    const levels = [0.2, 1, 0.05, 0.4]
    return Float32Array.from({ length: SLICE }, (_, i) =>
      levels.reduce((sum, level, k) => sum + 0.1 * level * Math.sin((2 * Math.PI * hz * (k + 1) * i) / RATE + k), 0),
    )
  }

  it.each([[104, 'tenor'], [139, 'alto'], [157, 'tenor']] as const)(
    'reads %s Hz as itself, not the octave above',
    (hz, instrument) => {
      const found = new PitchReader(SLICE, instrument).read(weakFundamental(hz), RATE)
      expect(Math.abs(centsBetween(found!, hz))).toBeLessThan(5)
    },
  )

  it('needs Mura’s octave setting: pitchy’s own reads these an octave too high', () => {
    const [hz] = PitchDetector.forFloat32Array(SLICE).findPitch(weakFundamental(157), RATE)
    expect(Math.abs(centsBetween(hz, 314))).toBeLessThan(10)
  })
})
