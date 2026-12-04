import { describe, expect, it } from 'vitest'
import { BEAT_ONE_HZ, CLICK_HZ } from '../metronome/metronome'
import { addAt, altoHz, metronomeClick, phrase, RATE, roomNoise, seconds, withEcho } from '../test/soundLab'
import { countInClicks, measureMicDelay } from './micDelay'

const START = 10 // audio-clock time of the take's first sample
const TEMPO = 90
const MUSIC_START = START + 4 // after a 1-bar count-in in 4/4
const CLICKS = countInClicks(MUSIC_START, TEMPO, 4)

// A take with the count-in clicks heard `delay` seconds late, through a room's echo
function take(delay: number | null, extra?: (sound: Float32Array) => void) {
  const sound = new Float32Array(seconds(5))
  if (delay !== null) {
    CLICKS.forEach((click, beat) => {
      const heard = metronomeClick(beat === 0 ? BEAT_ONE_HZ : CLICK_HZ, beat === 0 ? 0.3 : 0.18)
      addAt(sound, withEcho(heard), seconds(click - START + delay))
    })
  }
  extra?.(sound)
  return { sampleRate: RATE, startTime: START, samples: sound }
}

describe('countInClicks', () => {
  it('gives the count-in clicks before the music starts', () => {
    expect(countInClicks(10, 120, 4)).toEqual([8, 8.5, 9, 9.5])
    expect(countInClicks(10, 120, 0)).toEqual([])
  })
})

describe('measureMicDelay', () => {
  it.each([0, 0.012, 0.045, 0.2])('measures a %s s delay to within a millisecond', (delay) => {
    expect(measureMicDelay(take(delay), CLICKS)).toBeCloseTo(delay, 3)
  })

  it('still measures it in a noisy room', () => {
    const noisy = take(0.03, (sound) => {
      const noise = roomNoise(sound.length, 0.01)
      for (let i = 0; i < sound.length; i++) sound[i] += noise[i]
    })
    expect(measureMicDelay(noisy, CLICKS)).toBeCloseTo(0.03, 3)
  })

  it('still measures it when the player starts a pickup over the last click', () => {
    const withPickup = take(0.03, (sound) => {
      const pickup = phrase([{ hz: altoHz(67), start: CLICKS[3] - START - 0.01, length: 0.6 }], 5)
      for (let i = 0; i < sound.length; i++) sound[i] += pickup[i]
    })
    expect(measureMicDelay(withPickup, CLICKS)).toBeCloseTo(0.03, 3)
  })

  it('gives no answer when the clicks can’t be heard (headphones)', () => {
    expect(measureMicDelay(take(null), CLICKS)).toBeNull()
  })

  it('gives no answer with no count-in', () => {
    expect(measureMicDelay(take(0.03), [])).toBeNull()
  })
})
