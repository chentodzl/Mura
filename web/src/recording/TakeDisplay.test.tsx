import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubTakeFiles } from '../test/fakeAudio'
import { TakeDisplay } from './TakeDisplay'

const take = { url: 'blob:take-1', seconds: 42.3, fileName: 'Hw1 Scales, Nov 26 15.30.wav' }

describe('TakeDisplay', () => {
  beforeEach(() => {
    stubTakeFiles()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows how long the last take is', () => {
    render(<TakeDisplay take={take} />)
    expect(document.querySelector('.take-label')).toHaveTextContent('Last take · 0:42')
  })

  it('saves the take as a file named after the sheet and the time', () => {
    render(<TakeDisplay take={take} />)
    const save = screen.getByRole('link', { name: 'Save' })
    expect(save).toHaveAttribute('href', 'blob:take-1')
    expect(save).toHaveAttribute('download', 'Hw1 Scales, Nov 26 15.30.wav')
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

  it('moves through the take as it plays, and shows where it is', () => {
    const { container } = render(<TakeDisplay take={take} />)
    const audio = container.querySelector('audio')!
    Object.defineProperty(audio, 'currentTime', { value: 10.6, configurable: true, writable: true })
    act(() => {
      fireEvent.timeUpdate(audio)
    })
    const seek = screen.getByRole('slider', { name: 'Place in the take' })
    expect(seek).toHaveValue('10.6')
    expect(seek).toHaveAttribute('aria-valuetext', '0:11 of 0:42')
    expect(document.querySelector('.take-label')).toHaveTextContent('Last take · 0:11 / 0:42')
  })

  it('jumps to a place in the take when the bar is dragged', () => {
    const { container } = render(<TakeDisplay take={take} />)
    const audio = container.querySelector('audio')!
    fireEvent.change(screen.getByRole('slider', { name: 'Place in the take' }), { target: { value: '30' } })
    expect(audio.currentTime).toBe(30)
    expect(document.querySelector('.take-label')).toHaveTextContent('Last take · 0:30 / 0:42')
  })

  it('goes back to the start when the take ends', () => {
    const { container } = render(<TakeDisplay take={take} />)
    const audio = container.querySelector('audio')!
    fireEvent.change(screen.getByRole('slider', { name: 'Place in the take' }), { target: { value: '41' } })
    act(() => {
      fireEvent.ended(audio)
    })
    expect(screen.getByRole('slider', { name: 'Place in the take' })).toHaveValue('0')
    expect(document.querySelector('.take-label')).toHaveTextContent('Last take · 0:42')
  })
})
