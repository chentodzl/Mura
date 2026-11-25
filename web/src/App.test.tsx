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

    await user.click(screen.getByRole('button', { name: 'Open sheet music' }))
    expect(click).toHaveBeenCalled()
  })

  it('has one open button for every kind of music file', () => {
    render(<App />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByText('MusicXML, PDF or photo')).toBeInTheDocument()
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

  it.each(['song.pdf', 'IMG_0001.HEIC'])(
    'says PDF and photo reading is coming soon for %s',
    async (name) => {
      const user = userEvent.setup()
      render(<App />)

      await user.upload(fileInput(), new File(['data'], name))

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Reading PDFs and photos is coming soon',
      )
      expect(osmdMock.load).not.toHaveBeenCalled()
    },
  )

  it('explains when it cannot open a file', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.upload(fileInput(), new File(['data'], 'notes.docx'))

    expect(screen.getByRole('alert')).toHaveTextContent("Murora can't open this file")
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
