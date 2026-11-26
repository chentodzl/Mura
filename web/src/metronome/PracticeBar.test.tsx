import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { advanceTime, FakeAudioContext } from '../test/fakeAudio'
import { Metronome } from './metronome'
import { PracticeBar } from './PracticeBar'

function tempoBox() {
  return screen.getByRole('textbox', { name: 'Beats per minute' })
}

// Types a tempo and leaves the box, without userEvent (which waits on real timers)
function tempoBoxChange(value: string) {
  const box = tempoBox() as HTMLInputElement
  box.focus()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, value)
  box.dispatchEvent(new Event('input', { bubbles: true }))
  box.blur()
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
    expect(tempoBox()).toHaveValue('90')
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
    expect(FakeAudioContext.last?.clickTimes.length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('changes tempo with Slower and Faster', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)

    await user.click(screen.getByRole('button', { name: 'Faster' }))
    await user.click(screen.getByRole('button', { name: 'Faster' }))
    expect(tempoBox()).toHaveValue('92')
    await user.click(screen.getByRole('button', { name: 'Slower' }))
    expect(tempoBox()).toHaveValue('91')
  })

  it('takes a typed tempo when Enter is pressed', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)

    await user.clear(tempoBox())
    await user.type(tempoBox(), '132{Enter}')
    expect(tempoBox()).toHaveValue('132')
    expect(tempoBox()).not.toHaveFocus()
  })

  it('keeps a typed tempo inside the range', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)

    await user.clear(tempoBox())
    await user.type(tempoBox(), '500{Enter}')
    expect(tempoBox()).toHaveValue('240')
    expect(screen.getByRole('button', { name: 'Faster' })).toBeDisabled()
  })

  it('goes back to the last tempo if the box is left empty or not a number', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)

    await user.clear(tempoBox())
    await user.tab()
    expect(tempoBox()).toHaveValue('90')

    await user.clear(tempoBox())
    await user.type(tempoBox(), 'fast{Enter}')
    expect(tempoBox()).toHaveValue('90')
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
    expect(tempoBox()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByRole('button', { name: 'Faster' })).toBeEnabled()
    expect(tempoBox()).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Off' })).toBeEnabled()
  })

  it('shows one dot per beat of the bar', async () => {
    const user = userEvent.setup()
    const { container } = render(<PracticeBar beatsPerBar={3} />)
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(container.querySelectorAll('.beat-dots span')).toHaveLength(3)
  })

  it('shows the count-in beat by beat, then Playing', async () => {
    vi.useFakeTimers()
    try {
      render(<PracticeBar beatsPerBar={3} />)
      // At 120 BPM: beats at 0.05, 0.55, 1.05 s, then the music starts at 1.55 s
      act(() => tempoBoxChange('120'))
      act(() => screen.getByRole('button', { name: 'Start' }).click())
      expect(screen.getByRole('status')).toHaveTextContent('Counting in')

      const context = FakeAudioContext.last!
      act(() => advanceTime(context, 0.1))
      expect(beatNumber()).toBe('1')
      act(() => advanceTime(context, 0.5))
      expect(beatNumber()).toBe('2')
      act(() => advanceTime(context, 0.5))
      expect(beatNumber()).toBe('3')
      act(() => advanceTime(context, 0.5))
      expect(screen.getByRole('status')).toHaveTextContent('Playing')
      expect(screen.getByText('Playing', { selector: '.beat-status' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says Playing straight away when the count-in is off', async () => {
    const user = userEvent.setup()
    render(<PracticeBar />)
    await user.click(screen.getByRole('button', { name: 'Off' }))
    await user.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('status')).toHaveTextContent('Playing')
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
