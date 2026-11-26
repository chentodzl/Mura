import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeAudioContext } from '../test/fakeAudio'
import { Metronome } from './metronome'
import { PracticeBar } from './PracticeBar'

function tempoBox() {
  return screen.getByRole('textbox', { name: 'Beats per minute' })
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

  it('passes a tempo change to the metronome while it is running', async () => {
    const user = userEvent.setup()
    const setTempo = vi.spyOn(Metronome.prototype, 'setTempo')
    render(<PracticeBar />)
    await user.click(screen.getByRole('button', { name: 'Start' }))

    await user.click(screen.getByRole('button', { name: 'Faster' }))
    expect(setTempo).toHaveBeenLastCalledWith(91)
  })

  it('stops the clicks when the sheet closes', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<PracticeBar />)
    await user.click(screen.getByRole('button', { name: 'Start' }))

    unmount()
    expect(FakeAudioContext.last?.close).toHaveBeenCalled()
  })
})
