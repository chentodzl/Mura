import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { advanceTime, FakeAudioContext } from '../test/fakeAudio'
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

function beatNumber() {
  return document.querySelector('.beat-number')?.textContent
}

describe('PracticeBar', () => {
  beforeEach(() => {
    FakeAudioContext.last = undefined
    vi.stubGlobal('AudioContext', FakeAudioContext)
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

    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(FakeAudioContext.last).toBeDefined()
    expect(screen.getByRole('status')).toHaveTextContent('Get ready')
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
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
    const user = userEvent.setup()
    const setTempo = vi.spyOn(Metronome.prototype, 'setTempo')
    render(<PracticeBar />)
    setTempoTo('132')
    await user.click(screen.getByRole('button', { name: 'Start' }))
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
    await user.click(screen.getByRole('button', { name: 'Start' }))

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
    await user.click(screen.getByRole('button', { name: 'Start' }))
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
      act(() => screen.getByRole('button', { name: 'Start' }).click())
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
      act(() => screen.getByRole('button', { name: 'Start' }).click())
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
    await user.click(screen.getByRole('button', { name: 'Start' }))
    // No get-ready pause either: Off will later mean "wait for the first note"
    expect(screen.getByRole('status')).toHaveTextContent('Playing')
    expect(FakeAudioContext.last?.clicks).toHaveLength(1)
  })

  it('asks the metronome for a 3-second pause when counting in', async () => {
    const user = userEvent.setup()
    const start = vi.spyOn(Metronome.prototype, 'start')
    render(<PracticeBar />)
    await user.click(screen.getByRole('button', { name: 'Start' }))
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
    await user.click(screen.getByRole('button', { name: 'Start' }))

    expect(setBeatsPerBar).toHaveBeenCalledWith(6)
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ countInBars: 2 }))
  })

  it('stops the clicks when the sheet closes', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<PracticeBar />)
    await user.click(screen.getByRole('button', { name: 'Start' }))

    unmount()
    expect(FakeAudioContext.last?.close).toHaveBeenCalled()
  })
})
