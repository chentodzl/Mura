import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FakeOpenSheetMusicDisplay, osmdMock } from './test/mockOsmd'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))

function fileInput() {
  return screen.getByLabelText('Sheet music file')
}

describe('App', () => {
  beforeEach(() => {
    osmdMock.reset()
  })

  it('shows the app name and main heading', () => {
    render(<App />)
    expect(screen.getByText('Murora')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: /practise with a friend/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Murora listens as you play and shows you what to improve.'),
    ).toBeInTheDocument()
  })

  it('lists the three practice steps in order', () => {
    render(<App />)
    const steps = screen.getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]).toHaveTextContent('Bring in your music')
    expect(steps[1]).toHaveTextContent('Play along')
    expect(steps[2]).toHaveTextContent('See what to fix')
  })

  it('opens the file picker from the button', async () => {
    const user = userEvent.setup()
    render(<App />)
    const click = vi.spyOn(fileInput(), 'click')

    await user.click(screen.getByRole('button', { name: 'Open MusicXML' }))
    expect(click).toHaveBeenCalled()
  })

  it('shows PDF and photo buttons that are not connected yet', () => {
    render(<App />)
    expect(screen.getByRole('button', { name: 'Open PDF' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Take a photo' })).toBeDisabled()
  })

  it('shows the sheet after opening a MusicXML file', async () => {
    const user = userEvent.setup()
    render(<App />)
    const file = new File(['<score-partwise/>'], 'scale.musicxml')

    await user.upload(fileInput(), file)

    expect(screen.getByRole('heading', { name: 'scale.musicxml' })).toBeInTheDocument()
    expect(screen.queryByText(/practise with a friend/i)).not.toBeInTheDocument()
    await waitFor(() => expect(osmdMock.load).toHaveBeenCalledWith(file, 'scale.musicxml'))
  })

  it('explains when the file is not MusicXML', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.upload(fileInput(), new File(['%PDF'], 'song.pdf'))

    expect(screen.getByRole('alert')).toHaveTextContent('only open MusicXML files')
    expect(osmdMock.load).not.toHaveBeenCalled()
  })

  it('can open another file from the sheet page', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.upload(fileInput(), new File(['<a/>'], 'first.musicxml'))
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(1))

    await user.upload(fileInput(), new File(['<b/>'], 'second.mxl'))

    expect(screen.getByRole('heading', { name: 'second.mxl' })).toBeInTheDocument()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(2))
    expect(osmdMock.destroy).toHaveBeenCalledTimes(1) // the first sheet was cleaned up
  })
})
