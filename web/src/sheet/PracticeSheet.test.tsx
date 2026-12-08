import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PracticeSheet } from './PracticeSheet'
import { FakeOpenSheetMusicDisplay, osmdMock } from '../test/mockOsmd'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))

const file = new File(['<score-partwise/>'], 'Aurora.musicxml')
const pages = [new Blob(['one'], { type: 'image/jpeg' }), new Blob(['two'], { type: 'image/jpeg' })]

// A view that's hidden but kept drawn while the other shows
function isKept(element: HTMLElement) {
  return element.closest('.view-kept')?.hasAttribute('inert') ?? false
}

describe('PracticeSheet', () => {
  beforeEach(() => {
    osmdMock.reset()
  })

  it('has no switch for a MusicXML file, which has no original pages', () => {
    render(<PracticeSheet file={file} pages={[]} />)

    expect(screen.getByTestId('sheet-music')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Show' })).not.toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('starts on the scanned music, with a Scanned / Original switch', () => {
    render(<PracticeSheet file={file} pages={pages} />)

    expect(screen.getByRole('button', { name: 'Scanned' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'false')
    expect(isKept(screen.getByTestId('sheet-music'))).toBe(false)
    // The original pages wait, hidden, so they show straight away when asked for
    expect(isKept(screen.getByRole('img', { name: 'Page 1 of your music' }))).toBe(true)
  })

  it('shows every original page, and goes back to the scanned music', async () => {
    const user = userEvent.setup()
    render(<PracticeSheet file={file} pages={pages} />)

    await user.click(screen.getByRole('button', { name: 'Original' }))

    expect(screen.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true')
    expect(isKept(screen.getByRole('img', { name: 'Page 1 of your music' }))).toBe(false)
    expect(screen.getByRole('img', { name: 'Page 2 of your music' })).toBeInTheDocument()
    expect(screen.getByText('Your pages as you brought them in.')).toBeInTheDocument()
    // The scanned music is kept drawn (hidden), not drawn again
    expect(isKept(screen.getByTestId('sheet-music'))).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Scanned' }))

    expect(isKept(screen.getByRole('img', { name: 'Page 1 of your music' }))).toBe(true)
    expect(isKept(screen.getByTestId('sheet-music'))).toBe(false)
    expect(osmdMock.load).toHaveBeenCalledTimes(1)
  })

  it('comes back to where the player was in each view', async () => {
    const user = userEvent.setup()
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<PracticeSheet file={file} pages={pages} />)

    window.scrollY = 800
    await user.click(screen.getByRole('button', { name: 'Original' }))
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0) // the original opens at the top

    window.scrollY = 300
    await user.click(screen.getByRole('button', { name: 'Scanned' }))
    expect(scrollTo).toHaveBeenLastCalledWith(0, 800)

    await user.click(screen.getByRole('button', { name: 'Original' }))
    expect(scrollTo).toHaveBeenLastCalledWith(0, 300)
    scrollTo.mockRestore()
    window.scrollY = 0
  })
})
