import { describe, expect, it, vi } from 'vitest'
import { MIC_SETTINGS, micExplained, openMicrophone, rememberMicExplained } from './microphone'

function failingMic(name: string) {
  return { getUserMedia: vi.fn(async () => Promise.reject(new DOMException('No', name))) }
}

describe('openMicrophone', () => {
  it('asks for the sound as it is, without voice-call cleanup', async () => {
    const stream = {} as MediaStream
    const media = { getUserMedia: vi.fn(async () => stream) }
    expect(await openMicrophone(media)).toEqual({ stream })
    expect(media.getUserMedia).toHaveBeenCalledWith({ audio: MIC_SETTINGS })
    expect(MIC_SETTINGS).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
  })

  it('says the mic is blocked when the player says no', async () => {
    expect(await openMicrophone(failingMic('NotAllowedError'))).toEqual({ problem: 'blocked' })
    expect(await openMicrophone(failingMic('SecurityError'))).toEqual({ problem: 'blocked' })
  })

  it('says there is no microphone when none is found', async () => {
    expect(await openMicrophone(failingMic('NotFoundError'))).toEqual({ problem: 'no-mic' })
  })

  it('says something else went wrong for other errors', async () => {
    expect(await openMicrophone(failingMic('NotReadableError'))).toEqual({ problem: 'failed' })
  })

  it('says the mic is unavailable when the browser has no way to ask (not https)', async () => {
    const noMicrophoneApi = {} as Pick<MediaDevices, 'getUserMedia'>
    expect(await openMicrophone(noMicrophoneApi)).toEqual({ problem: 'unsupported' })
  })
})

describe('remembering the explanation', () => {
  it('starts not explained, and remembers once explained', () => {
    expect(micExplained()).toBe(false)
    rememberMicExplained()
    expect(micExplained()).toBe(true)
  })
})
