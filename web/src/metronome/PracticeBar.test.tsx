import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberMicExplained } from '../recording/microphone'
import { changeSettings } from '../settings/settings'
import {
  advanceTime,
  FakeAudioContext,
  FakeWorkletNode,
  stubMicrophone,
  stubTakeFiles,
} from '../test/fakeAudio'
import { Metronome } from './metronome'
import { GET_READY_SECONDS, PracticeBar } from './PracticeBar'

function tempoNumber(bpm = 90) {
  return screen.getByRole('button', { name: `Tempo ${bpm} BPM` })
}

// Sets a tempo through the tempo panel, without userEvent (which waits on real timers)
function setTempoTo(value: string) {
  act(() => tempoNumber().click())
  const box = screen.getByRole('textbox', { name: 'Beats per minute' }) as HTMLInputElement
  act(() => {
    box.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, value)
    box.dispatchEvent(new Event('input', { bubbles: true }))
    box.blur()
  })
}

// Presses Start and waits for the microphone to open (it takes a moment, even when allowed)
async function pressStart() {
  await act(async () => screen.getByRole('button', { name: 'Start' }).click())
}

async function pressButton(name: string) {
  await act(async () => screen.getByRole('button', { name }).click())
}

// A steady tone, as the pitch branch would hear it
function tone(hz: number, length: number) {
  return Float32Array.from({ length }, (_, i) => 0.3 * Math.sin((2 * Math.PI * hz * i) / 48000))
}

function micLabel() {
  return document.querySelector('.mic-label')?.textContent
}

function beatNumber() {
  return document.querySelector('.beat-number')?.textContent
}

describe('PracticeBar', () => {
  let mic: ReturnType<typeof stubMicrophone>

  beforeEach(() => {
    FakeAudioContext.last = undefined
    vi.stubGlobal('AudioContext', FakeAudioContext)
    mic = stubMicrophone('allow')
    // Most tests are about the metronome: skip the first-time explanation
    rememberMicExplained()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('starts at 90 BPM, stopped', () => {
    render(<PracticeBar />)
    expect(tempoNumber(90)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('makes no sound until Start is pressed', () => {
    render(<PracticeBar />)
    expect(FakeAudioContext.last).toBeUndefined()
  })

  it('switches between Start and Stop', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)

    await pressStart()
    expect(FakeAudioContext.last).toBeDefined()
    expect(screen.getByRole('status')).toHaveTextContent('Get ready')
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('stops when hidden for editing, keeping the tempo for when it shows again', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<PracticeBar />)
    await user.click(screen.getByRole('button', { name: 'Faster' }))
    await pressStart()

    rerender(<PracticeBar hidden />)
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start', hidden: true })).toBeInTheDocument()

    rerender(<PracticeBar />)
    expect(screen.getByRole('contentinfo')).toBeVisible()
    expect(tempoNumber(91)).toBeInTheDocument()
  })

  it('changes the tempo with Slower and Faster', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)

    await user.click(screen.getByRole('button', { name: 'Faster' }))
    await user.click(screen.getByRole('button', { name: 'Faster' }))
    expect(tempoNumber(92)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Slower' }))
    expect(tempoNumber(91)).toBeInTheDocument()
  })

  it('keeps a typed tempo inside the range', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)
    await user.click(tempoNumber())
    const box = screen.getByRole('textbox', { name: 'Beats per minute' })

    await user.clear(box)
    await user.type(box, '500{Enter}')
    expect(tempoNumber(240)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Faster' })).toBeDisabled()
  })

  it('plays at the tempo set in the panel', async () => {
    const setTempo = vi.spyOn(Metronome.prototype, 'setTempo')
    render(<PracticeBar />)
    setTempoTo('132')
    await pressStart()
    expect(setTempo).toHaveBeenLastCalledWith(132)
  })

  it('counts in for 1 bar unless another choice is picked', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)
    expect(screen.getByRole('button', { name: '1 bar' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: '2 bars' }))
    expect(screen.getByRole('button', { name: '2 bars' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '1 bar' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('locks tempo and count-in while running, and unlocks them on Stop', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)
    await pressStart()

    expect(screen.getByRole('button', { name: 'Faster' })).toBeDisabled()
    expect(tempoNumber()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByRole('button', { name: 'Faster' })).toBeEnabled()
    expect(tempoNumber()).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Off' })).toBeEnabled()
  })

  it('shows one dot per beat of the bar', async () => {
    const user = userEvent.setup()
    const { container } = render(<PracticeBar beatsPerBar={3} />)
    await user.click(screen.getByRole('button', { name: 'Off' }))
    await pressStart()
    expect(container.querySelectorAll('.beat-dots span')).toHaveLength(3)
  })

  it('waits 3 silent seconds, counts in beat by beat, then says Playing', async () => {
    vi.useFakeTimers()
    try {
      const { container } = render(<PracticeBar beatsPerBar={3} />)
      const dots = () => container.querySelectorAll('.beat-dots span')
      const litDots = () => container.querySelectorAll('.beat-dots span.on')
      // At 120 BPM: the pause shows 3, 2, 1 at 0.05, 1.05 and 2.05 s,
      // count-in clicks at 3.05, 3.55 and 4.05 s, and the music starts at 4.55 s
      setTempoTo('120')
      await pressStart()
      const context = FakeAudioContext.last!

      act(() => advanceTime(context, 0.1))
      expect(screen.getByRole('status')).toHaveTextContent('Get ready')
      expect(beatNumber()).toBe('3')
      expect(dots()).toHaveLength(0)
      act(() => advanceTime(context, 1))
      expect(beatNumber()).toBe('2')
      act(() => advanceTime(context, 1))
      expect(beatNumber()).toBe('1')
      expect(context.clicks).toHaveLength(0) // still silent

      act(() => advanceTime(context, 1))
      expect(screen.getByRole('status')).toHaveTextContent('Count-in')
      expect(beatNumber()).toBe('1')
      expect(dots()).toHaveLength(3)
      expect(litDots()).toHaveLength(1)
      act(() => advanceTime(context, 0.5))
      expect(beatNumber()).toBe('2')
      act(() => advanceTime(context, 0.5))
      expect(beatNumber()).toBe('3')

      act(() => advanceTime(context, 0.5))
      expect(screen.getByRole('status')).toHaveTextContent('Playing')
      expect(beatNumber()).toBe('')
      expect(litDots()).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('can be stopped during the pause, before any click', async () => {
    vi.useFakeTimers()
    try {
      render(<PracticeBar />)
      await pressStart()
      const context = FakeAudioContext.last!
      act(() => advanceTime(context, 1))
      act(() => screen.getByRole('button', { name: 'Stop' }).click())
      act(() => advanceTime(context, 5))

      expect(context.clicks).toHaveLength(0)
      expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('says Playing straight away when the count-in is off', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)
    await user.click(screen.getByRole('button', { name: 'Off' }))
    await pressStart()
    // No get-ready pause either: Off will later mean "wait for the first note"
    expect(screen.getByRole('status')).toHaveTextContent('Playing')
    expect(FakeAudioContext.last?.clicks).toHaveLength(1)
  })

  it('asks the metronome for a 3-second pause when counting in', async () => {
    const start = vi.spyOn(Metronome.prototype, 'start')
    render(<PracticeBar />)
    await pressStart()
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({ getReadySeconds: GET_READY_SECONDS, countInBars: 1 }),
    )
    expect(GET_READY_SECONDS).toBe(3)
  })

  it('uses the sheet\'s beats per bar for the count-in', async () => {
    const user = userEvent.setup()
    const start = vi.spyOn(Metronome.prototype, 'start')
    const setBeatsPerBar = vi.spyOn(Metronome.prototype, 'setBeatsPerBar')
    render(<PracticeBar beatsPerBar={6} />)
    await user.click(screen.getByRole('button', { name: '2 bars' }))
    await pressStart()

    expect(setBeatsPerBar).toHaveBeenCalledWith(6)
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ countInBars: 2 }))
  })

  it('stops the clicks when the sheet closes', async () => {
    const { unmount } = render(<PracticeBar />)
    await pressStart()

    unmount()
    expect(FakeAudioContext.last?.close).toHaveBeenCalled()
  })
  describe('the microphone', () => {
    it('explains why it needs the mic the first time, before the browser asks', async () => {
      localStorage.clear()
      render(<PracticeBar />)
      await pressStart()

      expect(screen.getByRole('dialog', { name: 'Mura needs to hear you play' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Use microphone' })).toHaveFocus()
      expect(mic.getUserMedia).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    })

    it('starts nothing on Not now', async () => {
      localStorage.clear()
      render(<PracticeBar />)
      await pressStart()
      await pressButton('Not now')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(mic.getUserMedia).not.toHaveBeenCalled()
      expect(FakeAudioContext.last?.clicks ?? []).toHaveLength(0)
    })

    it('closes the explanation with Escape', async () => {
      localStorage.clear()
      const user = userEvent.setup()
      render(<PracticeBar />)
      await pressStart()
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('asks the browser on Use microphone, then starts and shows Listening', async () => {
      localStorage.clear()
      render(<PracticeBar />)
      await pressStart()
      await pressButton('Use microphone')

      expect(mic.getUserMedia).toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
      expect(micLabel()).toBe('Listening')
    })

    it('only explains once', async () => {
      localStorage.clear()
      render(<PracticeBar />)
      await pressStart()
      await pressButton('Use microphone')
      await pressButton('Stop')
      await pressStart()

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    })

    it('records on the same audio clock as the clicks', async () => {
      const clocksMade = vi.fn()
      vi.stubGlobal(
        'AudioContext',
        class extends FakeAudioContext {
          constructor() {
            super()
            clocksMade()
          }
        },
      )
      render(<PracticeBar beatsPerBar={4} />)
      await pressButton('Off') // no pause, so the first click is booked straight away
      await pressStart()

      const context = FakeAudioContext.last!
      expect(clocksMade).toHaveBeenCalledTimes(1)
      expect(context.micSource?.stream).toBe(mic.stream)
      expect(context.clicks).toHaveLength(1)
    })

    it('hands over the take on Stop, with when the music started, and frees the mic', async () => {
      const onTake = vi.fn()
      render(<PracticeBar onTake={onTake} beatsPerBar={4} />)
      setTempoTo('120')
      await pressStart()
      FakeWorkletNode.last!.send(48000, [0.1, 0.2, 0.3])
      await pressButton('Stop')

      expect(onTake).toHaveBeenCalledTimes(1)
      const take = onTake.mock.calls[0][0]
      expect(take.audio.startTime).toBe(1)
      expect(take.audio.samples).toHaveLength(3)
      // 0.05 s start gap + 3 s to get ready + 4 count-in beats of 0.5 s
      expect(take.musicStartTime).toBeCloseTo(5.05)
      expect(mic.track.stop).toHaveBeenCalled()
      expect(micLabel()).toBeUndefined()
    })

    it('lights the level bars as the sound gets louder', async () => {
      render(<PracticeBar />)
      await pressStart()
      const lit = () => document.querySelectorAll('.mic-level span.on')
      expect(lit()).toHaveLength(0)
      FakeAudioContext.last!.micSample = 1
      await waitFor(() => expect(lit()).toHaveLength(5))
    })

    it('shows the written note it hears: a sounding B♭ is a G on the alto sheet', async () => {
      render(<PracticeBar />)
      await pressStart()
      FakeAudioContext.last!.pitchSound = (length) => tone(466.16, length)
      expect(await screen.findByText('G')).toBeInTheDocument()
      expect(screen.getByText('In tune')).toBeInTheDocument()
    })

    it('says when the note is sharp', async () => {
      render(<PracticeBar />)
      await pressStart()
      FakeAudioContext.last!.pitchSound = (length) => tone(466.16 * 2 ** (25 / 1200), length)
      expect(await screen.findByText('25¢ sharp')).toBeInTheDocument()
    })

    it('hides the note when it is switched off in settings', async () => {
      changeSettings({ showNote: false })
      render(<PracticeBar />)
      await pressStart()
      FakeAudioContext.last!.pitchSound = (length) => tone(466.16, length)
      FakeAudioContext.last!.micSample = 0.5
      await waitFor(() => expect(document.querySelectorAll('.mic-level span.on').length).toBeGreaterThan(0))
      expect(screen.queryByText('G')).not.toBeInTheDocument()
    })

    it('keeps the take after Stop, to listen to or save, named after the sheet', async () => {
      const files = stubTakeFiles()
      render(<PracticeBar sheetName="Hw1 Scales" />)
      await pressStart()
      FakeWorkletNode.last!.send(0, Array(96000).fill(0.1)) // 2 seconds at 48,000 a second
      await pressButton('Stop')

      expect(document.querySelector('.take-label')).toHaveTextContent('Last take · 0:02')
      const save = screen.getByRole('link', { name: 'Save' })
      expect(save.getAttribute('download')).toMatch(/^Hw1 Scales, [A-Z][a-z]{2} \d{1,2} \d\d\.\d\d\.wav$/)
      const wav = files.createObjectURL.mock.calls[0][0]
      expect(wav.type).toBe('audio/wav')
      expect(wav.size).toBe(44 + 96000 * 2)
    })

    it('replaces the last take when Start is pressed again, and frees its memory', async () => {
      const files = stubTakeFiles()
      render(<PracticeBar />)
      await pressStart()
      FakeWorkletNode.last!.send(0, Array(48000).fill(0.1))
      await pressButton('Stop')
      await pressStart()

      expect(screen.queryByText(/Last take/)).not.toBeInTheDocument()
      expect(files.revokeObjectURL).toHaveBeenCalledWith('blob:take-1')
    })

    it('keeps no take when stopped almost straight away', async () => {
      stubTakeFiles()
      render(<PracticeBar />)
      await pressStart()
      FakeWorkletNode.last!.send(0, Array(4800).fill(0.1)) // a tenth of a second
      await pressButton('Stop')
      expect(screen.queryByText(/Last take/)).not.toBeInTheDocument()
    })

    it('forgets the take when the sheet closes', async () => {
      const files = stubTakeFiles()
      const { unmount } = render(<PracticeBar />)
      await pressStart()
      FakeWorkletNode.last!.send(0, Array(48000).fill(0.1))
      await pressButton('Stop')
      unmount()
      expect(files.revokeObjectURL).toHaveBeenCalledWith('blob:take-1')
    })

    it('says how to fix a blocked mic, without starting', async () => {
      mic = stubMicrophone('NotAllowedError')
      render(<PracticeBar />)
      await pressStart()

      expect(screen.getByRole('dialog', { name: 'The microphone is off for Mura' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
      await pressButton('Got it')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('can still practise with the metronome only', async () => {
      const onTake = vi.fn()
      mic = stubMicrophone('NotAllowedError')
      render(<PracticeBar onTake={onTake} />)
      await pressStart()
      await pressButton('Metronome only')

      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
      expect(micLabel()).toBe('Mic off')
      await pressButton('Stop')
      expect(onTake).not.toHaveBeenCalled()
      expect(screen.queryByText(/Last take/)).not.toBeInTheDocument()
    })

    it.each([
      ['NotFoundError', 'No microphone found'],
      ['NotReadableError', 'The microphone didn’t start'],
    ])('explains a %s', async (error, title) => {
      mic = stubMicrophone(error)
      render(<PracticeBar />)
      await pressStart()
      expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument()
    })

    it('says so when the browser has no microphone at all (not https)', async () => {
      vi.stubGlobal('navigator', { ...navigator, mediaDevices: undefined })
      render(<PracticeBar />)
      await pressStart()
      expect(screen.getByRole('dialog', { name: 'The microphone isn’t available here' })).toBeInTheDocument()
    })

    it('frees the mic if the sheet closes while the browser is still asking', async () => {
      let allow: (stream: MediaStream) => void = () => {}
      mic.getUserMedia.mockImplementationOnce(() => new Promise((resolve) => (allow = resolve)))
      const { unmount } = render(<PracticeBar />)
      await pressStart()
      expect(micLabel()).toBe('Opening mic…')

      unmount()
      await act(async () => allow(mic.stream))
      expect(mic.track.stop).toHaveBeenCalled()
    })

    it('frees the mic when the sheet closes mid-practice', async () => {
      const { unmount } = render(<PracticeBar />)
      await pressStart()
      unmount()
      expect(mic.track.stop).toHaveBeenCalled()
    })
  })
})
