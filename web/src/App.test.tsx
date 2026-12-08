import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { preparePages } from './scan/pages'
import { loadOpenSheet, saveOpenSheet } from './storage/openSheet'
import { loadScan } from './storage/scanProgress'
import { FakeOpenSheetMusicDisplay, osmdMock } from './test/mockOsmd'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))

// Scanning: a page per picked file, and a scanner that answers with one full bar
vi.mock('./scan/pages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scan/pages')>()),
  preparePages: vi.fn(async (file: File) => [
    { id: `page-${file.name}`, source: file.name.endsWith('.pdf') ? 'pdf' : 'photo', image: new Blob(['x']) },
  ]),
}))
vi.mock('./scan/scanClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scan/scanClient')>()),
  scanPage: vi.fn(async () =>
    '<score-partwise><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note></measure></part></score-partwise>',
  ),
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

async function openFile(file: File | File[]) {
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
    expect(screen.getByText('Mura')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: /practise with a friend/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Mura listens as you play and shows you what to improve.'),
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
    const close = topBar.getByRole('button', { name: 'Close' })
    expect(close).toHaveTextContent('') // a cross icon, named for screen readers
    expect(close).toHaveAttribute('title', 'Close')
    expect(topBar.getByRole('heading', { name: 'scale.musicxml' })).toBeInTheDocument()
    const openAnother = topBar.getByRole('button', { name: 'Open another' })
    expect(openAnother).toHaveTextContent('') // a folder icon, named for screen readers
    expect(openAnother).toHaveAttribute('title', 'Open another')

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

  it.each(['song.pdf', 'IMG_0001.HEIC', 'page.jpg'])(
    'brings %s in through the scanning screens',
    async (name) => {
      await renderApp()

      await openFile(new File(['data'], name))

      expect(await screen.findByRole('heading', { name: 'Bring in your music' })).toBeInTheDocument()
      expect(vi.mocked(preparePages)).toHaveBeenCalledWith(expect.objectContaining({ name }))
      expect(osmdMock.load).not.toHaveBeenCalled()
    },
  )

  it('takes several photos at once, one per page', async () => {
    await renderApp()

    await openFile([new File(['a'], 'p1.jpg'), new File(['b'], 'p2.jpg')])

    expect(await screen.findAllByText(/^Page \d$/)).toHaveLength(2)
  })

  it('opens the scanned music as a sheet when reading is done', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openFile(new File(['data'], 'Aurora.pdf'))

    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Start practising' }))

    expect(screen.getByRole('heading', { name: 'Aurora.musicxml' })).toBeInTheDocument()
    await waitFor(() => expect(osmdMock.load).toHaveBeenCalled())
    const opened = osmdMock.load.mock.calls[0][0] as File
    expect(await opened.text()).toContain('score-partwise')
  })

  it('goes back to where it was when scanning is cancelled', async () => {
    const user = userEvent.setup()
    await renderApp()
    await openFile(new File(['data'], 'Aurora.pdf'))

    await user.click(await screen.findByRole('button', { name: /cancel/i }))

    expect(screen.getByRole('button', { name: 'Open sheet music' })).toBeInTheDocument()
  })

  it('explains when it cannot open a file', async () => {
    await renderApp()

    await openFile(new File(['data'], 'notes.docx'))

    expect(screen.getByRole('alert')).toHaveTextContent("Mura can't open this file")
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

  describe('remembering a scan in progress', () => {
    it('comes back to the scanning screens after a refresh', async () => {
      const { unmount } = await renderApp()
      await openFile(new File(['data'], 'Aurora.pdf'))
      await screen.findByRole('button', { name: 'Read the music' })
      await waitFor(async () => expect(await loadScan()).not.toBeNull())
      vi.mocked(preparePages).mockClear()

      unmount() // the refresh
      render(<App />)

      expect(await screen.findByRole('heading', { name: '1 page found in Aurora.pdf' })).toBeInTheDocument()
      expect(preparePages).not.toHaveBeenCalled()
    })

    it('forgets the scan once the music opens', async () => {
      const user = userEvent.setup()
      await renderApp()
      await openFile(new File(['data'], 'Aurora.pdf'))
      await user.click(await screen.findByRole('button', { name: 'Read the music' }))
      await user.click(await screen.findByRole('button', { name: 'Start practising' }))

      await waitFor(async () => expect(await loadScan()).toBeNull())
      expect(screen.getByRole('heading', { name: 'Aurora.musicxml' })).toBeInTheDocument()
    })

    it('forgets the scan when it is cancelled', async () => {
      const user = userEvent.setup()
      await renderApp()
      await openFile(new File(['data'], 'Aurora.pdf'))
      await screen.findByRole('button', { name: 'Read the music' })
      await waitFor(async () => expect(await loadScan()).not.toBeNull())

      await user.click(screen.getByRole('button', { name: /cancel/i }))

      await waitFor(async () => expect(await loadScan()).toBeNull())
    })
  })

  describe('original pages on the practice page', () => {
    it('keeps a scanned sheet\'s original pages to switch to, after a refresh too', async () => {
      const { unmount } = await renderApp()
      const user = await openFile(new File(['%PDF'], 'Aurora.pdf'))
      await user.click(await screen.findByRole('button', { name: 'Read the music' }))
      await user.click(await screen.findByRole('button', { name: /start practising/i }))

      await user.click(await screen.findByRole('button', { name: 'Show Scanned or Original' }))
      await user.click(screen.getByRole('button', { name: 'Original' }))
      expect(screen.getByRole('img', { name: 'Page 1 of your music' })).toBeInTheDocument()
      await waitFor(async () => expect((await loadOpenSheet())?.pages).toHaveLength(1))

      unmount() // the refresh
      render(<App />)

      expect(await screen.findByRole('button', { name: 'Show Scanned or Original' })).toBeInTheDocument()
    })

    it('edits a scanned sheet in its own screen, keeping the practice bar for after', async () => {
      await renderApp()
      const user = await openFile(new File(['%PDF'], 'Aurora.pdf'))
      await user.click(await screen.findByRole('button', { name: 'Read the music' }))
      await user.click(await screen.findByRole('button', { name: /start practising/i }))
      await user.click(await screen.findByRole('button', { name: 'Faster' }))

      const edit = within(screen.getByRole('banner')).getByRole('button', { name: 'Edit' })
      expect(edit).toHaveTextContent('') // a pencil icon, named for screen readers
      expect(edit).toHaveAttribute('title', 'Edit')
      await user.click(edit)

      expect(await screen.findByRole('heading', { name: 'Editing: Aurora' })).toBeInTheDocument()
      expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Show Scanned or Original' })).toBeInTheDocument()

      await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Done' }))

      expect(screen.getByRole('heading', { name: 'Aurora.musicxml' })).toBeInTheDocument()
      expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Export' })).toBeInTheDocument()
      expect(within(screen.getByRole('contentinfo')).getByRole('button', { name: /91/ })).toBeInTheDocument()
      // Still remembered with its pages and checking, for a refresh and the next edit
      await waitFor(async () => expect((await loadOpenSheet())?.review).toBeDefined())
      expect((await loadOpenSheet())?.pages).toHaveLength(1)
    })

    it('asks before closing a scanned sheet, then forgets it', async () => {
      await renderApp()
      const user = await openFile(new File(['%PDF'], 'Aurora.pdf'))
      await user.click(await screen.findByRole('button', { name: 'Read the music' }))
      await user.click(await screen.findByRole('button', { name: /start practising/i }))
      await waitFor(async () => expect(await loadOpenSheet()).not.toBeNull())

      await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Close' }))
      const warning = screen.getByRole('alertdialog', { name: 'Close this sheet?' })
      expect(screen.getByRole('heading', { name: 'Aurora.musicxml' })).toBeInTheDocument()

      await user.click(within(warning).getByRole('button', { name: 'Close' }))

      expect(screen.getByRole('button', { name: 'Open sheet music' })).toBeInTheDocument()
      await waitFor(async () => expect(await loadOpenSheet()).toBeNull())
    })

    it('goes back to practising from Cancel', async () => {
      await renderApp()
      const user = await openFile(new File(['%PDF'], 'Aurora.pdf'))
      await user.click(await screen.findByRole('button', { name: 'Read the music' }))
      await user.click(await screen.findByRole('button', { name: /start practising/i }))
      await user.click(await within(screen.getByRole('banner')).findByRole('button', { name: 'Edit' }))

      await user.click(await within(screen.getByRole('banner')).findByRole('button', { name: 'Cancel' }))

      expect(screen.getByRole('heading', { name: 'Aurora.musicxml' })).toBeInTheDocument()
      expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    })

    it('has no switch, Edit or Export for a MusicXML file', async () => {
      await renderApp()
      await openFile(new File(['<score-partwise/>'], 'scale.musicxml'))
      await waitFor(() => expect(osmdMock.render).toHaveBeenCalled())

      expect(screen.queryByRole('button', { name: 'Show Scanned or Original' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()
    })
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
