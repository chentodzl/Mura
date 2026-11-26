import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { loadOpenSheet, saveOpenSheet } from './storage/openSheet'
import { FakeOpenSheetMusicDisplay, osmdMock } from './test/mockOsmd'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))

function fileInput() {
  return screen.getByLabelText('Sheet music file')
}

// Shows the app and waits until it has checked for a saved sheet
async function renderApp() {
  const view = render(<App />)
  await screen.findByRole('button', { name: /open/i })
  return view
}

async function openFile(file: File) {
  const user = userEvent.setup()
  await user.upload(fileInput(), file)
  return user
}

describe('App', () => {
  beforeEach(() => {
    osmdMock.reset()
  })

  it('shows the app name and main heading', async () => {
    await renderApp()
    expect(screen.getByText('Murora')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: /practise with a friend/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Murora listens as you play and shows you what to improve.'),
    ).toBeInTheDocument()
  })

  it('lists the three practice steps in order', async () => {
    await renderApp()
    const steps = screen.getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]).toHaveTextContent('Bring in your music')
    expect(steps[1]).toHaveTextContent('Play along')
    expect(steps[2]).toHaveTextContent('See what to fix')
  })

  it('opens the file picker from the button', async () => {
    const user = userEvent.setup()
    await renderApp()
    const click = vi.spyOn(fileInput(), 'click')

    await user.click(screen.getByRole('button', { name: 'Open sheet music' }))
    expect(click).toHaveBeenCalled()
  })

  it('has one open button for every kind of music file', async () => {
    await renderApp()
    expect(screen.getAllByRole('button', { name: /open/i })).toHaveLength(1)
    expect(screen.getByText('MusicXML, PDF or photo')).toBeInTheDocument()
  })

  it('shows the sheet after opening a MusicXML file', async () => {
    await renderApp()
    const file = new File(['<score-partwise/>'], 'scale.musicxml')

    await openFile(file)

    expect(screen.getByRole('heading', { name: 'scale.musicxml' })).toBeInTheDocument()
    expect(screen.queryByText(/practise with a friend/i)).not.toBeInTheDocument()
    await waitFor(() => expect(osmdMock.load).toHaveBeenCalledWith(file, 'scale.musicxml'))
  })

  it('puts Close, the file name and Open another in the top bar of the sheet page', async () => {
    await renderApp()
    const user = await openFile(new File(['<score-partwise/>'], 'scale.musicxml'))

    const topBar = within(screen.getByRole('banner'))
    expect(topBar.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    expect(topBar.getByRole('heading', { name: 'scale.musicxml' })).toBeInTheDocument()
    const openAnother = topBar.getByRole('button', { name: 'Open another' })

    const click = vi.spyOn(fileInput(), 'click')
    await user.click(openAnother)
    expect(click).toHaveBeenCalled()
  })

  it('has a settings gear in the top bar on both pages, with the panel closed', async () => {
    await renderApp()
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Settings' }),
    ).toBeInTheDocument()

    await openFile(new File(['<score-partwise/>'], 'scale.musicxml'))
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Settings' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument()
  })

  it('shows the tempo and Start in a bottom bar on the sheet page only', async () => {
    await renderApp()
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()

    await openFile(new File(['<score-partwise/>'], 'scale.musicxml'))
    const bottomBar = within(screen.getByRole('contentinfo'))
    expect(bottomBar.getByRole('group', { name: 'Tempo' })).toBeInTheDocument()
    expect(bottomBar.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it.each(['song.pdf', 'IMG_0001.HEIC'])(
    'says PDF and photo reading is coming soon for %s',
    async (name) => {
      await renderApp()

      await openFile(new File(['data'], name))

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Reading PDFs and photos is coming soon',
      )
      expect(osmdMock.load).not.toHaveBeenCalled()
    },
  )

  it('explains when it cannot open a file', async () => {
    await renderApp()

    await openFile(new File(['data'], 'notes.docx'))

    expect(screen.getByRole('alert')).toHaveTextContent("Murora can't open this file")
    expect(osmdMock.load).not.toHaveBeenCalled()
  })

  it('can open another file from the sheet page', async () => {
    await renderApp()
    await openFile(new File(['<a/>'], 'first.musicxml'))
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(1))

    await openFile(new File(['<b/>'], 'second.mxl'))

    expect(screen.getByRole('heading', { name: 'second.mxl' })).toBeInTheDocument()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(2))
    expect(osmdMock.destroy).toHaveBeenCalledTimes(1) // the first sheet was cleaned up
  })

  describe('remembering the open sheet', () => {
    it('brings the sheet back after a refresh', async () => {
      const { unmount } = await renderApp()
      await openFile(new File(['<score-partwise/>'], 'scale.musicxml'))
      await waitFor(async () => expect(await loadOpenSheet()).not.toBeNull())

      unmount() // the refresh
      render(<App />)

      expect(await screen.findByRole('heading', { name: 'scale.musicxml' })).toBeInTheDocument()
      await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(2))
    })

    it('opens straight to a sheet saved earlier', async () => {
      await saveOpenSheet(new File(['<score-partwise/>'], 'saved.mxl'))

      render(<App />)

      expect(await screen.findByRole('heading', { name: 'saved.mxl' })).toBeInTheDocument()
      expect(screen.queryByText(/practise with a friend/i)).not.toBeInTheDocument()
    })

    it('goes home and forgets the sheet when closed', async () => {
      await renderApp()
      const user = await openFile(new File(['<score-partwise/>'], 'scale.musicxml'))
      await waitFor(async () => expect(await loadOpenSheet()).not.toBeNull())

      await user.click(screen.getByRole('button', { name: 'Close' }))

      expect(screen.getByRole('button', { name: 'Open sheet music' })).toBeInTheDocument()
      await waitFor(async () => expect(await loadOpenSheet()).toBeNull())
    })

    it('does not remember a file that cannot be read', async () => {
      osmdMock.load.mockRejectedValue(new Error('not MusicXML'))
      await renderApp()

      await openFile(new File(['oops'], 'broken.musicxml'))

      await screen.findByText(/couldn't read this file/)
      expect(await loadOpenSheet()).toBeNull()
    })
  })
})
