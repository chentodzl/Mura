import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubTakeFiles } from '../test/fakeAudio'
import { TakeDisplay } from './TakeDisplay'

const take = { url: 'blob:take-1', seconds: 42.3, fileName: 'Hw1 Scales, 26 Nov 3.30 pm.wav' }

describe('TakeDisplay', () => {
  beforeEach(() => {
    stubTakeFiles()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows how long the last take is', () => {
    render(<TakeDisplay take={take} />)
    expect(screen.getByText('Last take · 0:42')).toBeInTheDocument()
  })

  it('saves the take as a file named after the sheet and the time', () => {
    render(<TakeDisplay take={take} />)
    const save = screen.getByRole('link', { name: 'Save' })
    expect(save).toHaveAttribute('href', 'blob:take-1')
    expect(save).toHaveAttribute('download', 'Hw1 Scales, 26 Nov 3.30 pm.wav')
  })

  it('plays the take with Listen, and pauses it again', async () => {
    const user = userEvent.setup()
    render(<TakeDisplay take={take} />)
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Listen' })).toBeInTheDocument()
  })

  it('shows how far through it is, and starts over at the end', () => {
    const { container } = render(<TakeDisplay take={take} />)
    const audio = container.querySelector('audio')!
    const bar = () => container.querySelector<HTMLElement>('.take-progress span')!.style.width
    Object.defineProperty(audio, 'duration', { value: 40, configurable: true })
    Object.defineProperty(audio, 'currentTime', { value: 10, configurable: true, writable: true })
    act(() => {
      fireEvent.timeUpdate(audio)
    })
    expect(bar()).toBe('25%')
    act(() => {
      fireEvent.ended(audio)
    })
    expect(bar()).toBe('0%')
  })
})
