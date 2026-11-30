import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PageError, type PreparedPage } from './pages'
import { ScanError, type ScanPage } from './scanClient'
import { ScanFlow } from './ScanFlow'
import { FakeOpenSheetMusicDisplay } from '../test/mockOsmd'
import { loadScan, type SavedScan } from '../storage/scanProgress'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))
import { timeLeftText } from './progress'

// One bar of 4/4 from the "scanner"; `beats` < 4 makes a bar Murora is unsure about
function pageXml(label: string, beats = 4) {
  return `<score-partwise><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>5</octave></pitch><duration>${beats}</duration></note><!-- ${label} --></measure><measure number="2"><note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration></note></measure></part></score-partwise>`
}

// Each picked file gives pages whose image text says which page it is
function fakePrepare(pagesPerFile = 1) {
  return vi.fn(async (file: File): Promise<PreparedPage[]> =>
    Array.from({ length: pagesPerFile }, (_, i) => ({
      id: `${file.name}#${i + 1}`,
      source: file.name.endsWith('.pdf') ? 'pdf' : 'photo',
      image: new Blob([`${file.name}#${i + 1}`]),
    })),
  )
}

// A scanner that answers with the page's own label, so tests can see the order
function fakeScanner(answer?: (label: string) => string | Error): ScanPage & ReturnType<typeof vi.fn> {
  return vi.fn(async (image: Blob) => {
    const label = await image.text()
    const result = answer ? answer(label) : pageXml(label)
    if (result instanceof Error) throw result
    return result
  })
}

function setup(
  files: File[],
  options: { pagesPerFile?: number; scanPage?: ScanPage; saved?: SavedScan } = {},
) {
  const onDone = vi.fn()
  const onCancel = vi.fn()
  const preparePages = fakePrepare(options.pagesPerFile)
  const scanPage = options.scanPage ?? fakeScanner()
  const view = render(
    <ScanFlow
      files={files}
      saved={options.saved}
      onDone={onDone}
      onCancel={onCancel}
      preparePages={preparePages}
      scanPage={scanPage}
    />,
  )
  return { ...view, onDone, onCancel, preparePages, scanPage, user: userEvent.setup() }
}

// A refresh: once the screen has saved the given step, start it again from what was saved
async function refresh(unmount: () => void, step: SavedScan['step'], scanPage?: ScanPage) {
  await waitFor(async () => expect((await loadScan())?.step).toBe(step))
  unmount()
  const saved = (await loadScan())!
  return setup([], { saved, scanPage })
}

const pdf = new File(['%PDF'], 'Aurora.pdf', { type: 'application/pdf' })
const photo = (name: string) => new File(['jpeg'], name, { type: 'image/jpeg' })

function pageLabels() {
  return screen.getAllByText(/^Page \d+$/).map((label) => label.textContent)
}

describe('ScanFlow: checking the pages', () => {
  it('lists the pages of a PDF and offers to remove a cover', async () => {
    setup([pdf], { pagesPerFile: 3 })

    expect(await screen.findByRole('heading', { name: '3 pages found in Aurora.pdf' })).toBeInTheDocument()
    expect(screen.getByText("Remove any page that isn't music, e.g. a cover. Drag to reorder.")).toBeInTheDocument()
    expect(pageLabels()).toEqual(['Page 1', 'Page 2', 'Page 3'])
    expect(screen.queryByRole('button', { name: '+ Add a page' })).not.toBeInTheDocument()
    expect(screen.getByText('Reading takes about 20 seconds a page.')).toBeInTheDocument()
  })

  it('has no photo tip', async () => {
    setup([photo('p1.jpg')])
    await screen.findByRole('heading', { name: 'Your photos, in playing order' })
    expect(screen.queryByText(/shadow/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/tip/i)).not.toBeInTheDocument()
  })

  it('shows "Opening…" while the pages are being prepared', () => {
    setup([pdf])
    expect(screen.getByText('Opening Aurora.pdf…')).toBeInTheDocument()
  })

  it('lets photos be added, one page each', async () => {
    const { user } = setup([photo('p1.jpg')])
    expect(await screen.findByText('Add every page of the piece. Drag to reorder.')).toBeInTheDocument()

    await user.upload(screen.getByLabelText('Add a page'), [photo('p2.jpg'), photo('p3.jpg')])

    expect(pageLabels()).toEqual(['Page 1', 'Page 2', 'Page 3'])
  })

  it('removes a page, and goes back when the last one is removed', async () => {
    const { user, onCancel } = setup([pdf], { pagesPerFile: 2 })
    await user.click(await screen.findByRole('button', { name: 'Remove page 1' }))
    expect(pageLabels()).toEqual(['Page 1'])
    expect(onCancel).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Remove page 1' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('moves a photo with the arrow keys, and reads pages in the new order', async () => {
    const { user, scanPage } = setup([photo('a.jpg'), photo('b.jpg'), photo('c.jpg')])
    const first = await screen.findByLabelText(/^Page 1\. Drag/)
    first.focus()
    await user.keyboard('{ArrowRight}{ArrowRight}')

    await user.click(screen.getByRole('button', { name: 'Read the music' }))
    await screen.findByRole('heading', { name: 'Read 3 pages' })
    const order = await Promise.all(
      vi.mocked(scanPage).mock.calls.map(([image]) => (image as Blob).text()),
    )
    expect(order).toEqual(['b.jpg#1', 'c.jpg#1', 'a.jpg#1'])
  })

  it('moves a photo by dragging it', async () => {
    const { user, scanPage } = setup([photo('a.jpg'), photo('b.jpg')])
    const items = await screen.findAllByRole('listitem')
    // Lay the two pages side by side for the test page, which has no layout
    items.slice(0, 2).forEach((item, i) => {
      item.getBoundingClientRect = () => ({ left: i * 140, top: 0, width: 120, height: 156 }) as DOMRect
    })
    const firstImage = screen.getByLabelText(/^Page 1\. Drag/)
    fireEvent.pointerDown(firstImage, { pointerId: 1, clientX: 60, clientY: 70 })
    fireEvent.pointerMove(firstImage, { pointerId: 1, clientX: 200, clientY: 70 })
    fireEvent.pointerUp(firstImage, { pointerId: 1 })

    await user.click(screen.getByRole('button', { name: 'Read the music' }))
    await screen.findByRole('heading', { name: 'Read 2 pages' })
    const first = await (vi.mocked(scanPage).mock.calls[0][0] as Blob).text()
    expect(first).toBe('b.jpg#1')
  })

  it('lets PDF pages be dragged into order too', async () => {
    const { user, scanPage } = setup([pdf], { pagesPerFile: 3 })
    const items = await screen.findAllByRole('listitem')
    items.forEach((item, i) => {
      item.getBoundingClientRect = () => ({ left: i * 140, top: 0, width: 120, height: 156 }) as DOMRect
    })
    // Drag page 3 to the front
    const third = screen.getByLabelText(/^Page 3\. Drag/)
    fireEvent.pointerDown(third, { pointerId: 1, clientX: 340, clientY: 70 })
    fireEvent.pointerMove(third, { pointerId: 1, clientX: 20, clientY: 70 })
    fireEvent.pointerUp(third, { pointerId: 1 })

    await user.click(screen.getByRole('button', { name: 'Read the music' }))
    await screen.findByRole('heading', { name: 'Read 3 pages' })
    const order = await Promise.all(
      vi.mocked(scanPage).mock.calls.map(([image]) => (image as Blob).text()),
    )
    expect(order).toEqual(['Aurora.pdf#3', 'Aurora.pdf#1', 'Aurora.pdf#2'])
  })

  it("explains when a photo can't be opened", async () => {
    const onCancel = vi.fn()
    render(
      <ScanFlow
        files={[photo('IMG_1.HEIC')]}
        onDone={vi.fn()}
        onCancel={onCancel}
        preparePages={async () => {
          throw new PageError('unreadable-photo')
        }}
        scanPage={fakeScanner()}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Murora can't open this photo. Try a JPG or PNG photo.",
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back' }))
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('ScanFlow: reading', () => {
  it('shows each page waiting, reading or read, with time left', async () => {
    let finishFirst: (xml: string) => void = () => {}
    const scanPage = vi.fn(
      () => new Promise<string>((resolve) => {
        finishFirst = resolve
      }),
    )
    const { user } = setup([pdf], { pagesPerFile: 2, scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    expect(screen.getByRole('heading', { name: 'Reading your music' })).toBeInTheDocument()
    const [first, second] = screen.getAllByRole('listitem')
    expect(within(first).getByText('Reading…')).toBeInTheDocument()
    expect(within(second).getByText('Waiting')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument()
    expect(screen.getByText(/^About \d+ s left$/)).toBeInTheDocument()
    expect(screen.getByText(/thrown away, never stored/)).toBeInTheDocument()

    await act(async () => finishFirst(pageXml('one')))
    expect(within(first).getByText('Read')).toBeInTheDocument()
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
  })

  it('reads the pages in order, then shows what came out', async () => {
    const scanPage = fakeScanner((label) => pageXml(label, label.endsWith('#2') ? 3 : 4))
    const { user } = setup([pdf], { pagesPerFile: 2, scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    expect(await screen.findByRole('heading', { name: 'Read 2 pages' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your music is ready' })).toBeInTheDocument()
    expect(screen.getByText(/^4 bars ·/)).toBeInTheDocument()
    expect(screen.getByText('1 bar')).toBeInTheDocument() // Murora is unsure about…
    expect(screen.getByText('Have a quick look at those bars before you practise.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check the bar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Skip and start practising' })).toBeInTheDocument()
  })

  it('hands back one MusicXML file with every page, named after the PDF', async () => {
    const { user, onDone } = setup([pdf], { pagesPerFile: 2 })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Start practising' }))

    const file = onDone.mock.calls[0][0] as File
    expect(file.name).toBe('Aurora.musicxml')
    const xml = await file.text()
    expect(xml.indexOf('Aurora.pdf#1')).toBeLessThan(xml.indexOf('Aurora.pdf#2'))
    expect(xml).toContain('new-page="yes"')
  })

  it('opens the review screen to check the unsure bars, and back again', async () => {
    const scanPage = fakeScanner((label) => pageXml(label, 5)) // bar 1 too long
    const { user } = setup([photo('p.jpg')], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Check the bar' }))

    expect(screen.getByRole('heading', { name: 'Check your music' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bar 1 · the notes don’t add up' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /back/i }))
    expect(screen.getByRole('heading', { name: 'Read 1 page' })).toBeInTheDocument()
  })

  it('skipping the review still checks rhythm problems for pitch and tempo', async () => {
    const scanPage = fakeScanner((label) => pageXml(label, 5)) // bar 1 too long
    const { user, onDone } = setup([photo('p.jpg')], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Skip and start practising' }))

    const xml = await (onDone.mock.calls[0][0] as File).text()
    expect(xml).toContain('<miscellaneous-field name="murora-bar-checks">1:pitch-and-tempo</miscellaneous-field>')
  })

  it('says when Murora is sure about every bar', async () => {
    const { user } = setup([photo('p.jpg')])
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    expect(await screen.findByText(/Murora is sure about every bar\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Check/ })).not.toBeInTheDocument()
  })

  it('says when most bars may need a look', async () => {
    // Both bars too long (5 beats in 4/4), like homr's reading of the Bach piano piece
    const bothBad = (label: string) => pageXml(label, 5).replace('<duration>4</duration>', '<duration>5</duration>')
    const { user } = setup([photo('p.jpg')], { scanPage: fakeScanner(bothBad) })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    expect(await screen.findByText('This music was hard to read, so most bars may need a look.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check the 2 bars' })).toBeInTheDocument()
  })

  it('stops reading when cancelled', async () => {
    let signal: AbortSignal | undefined
    const scanPage = vi.fn((_: Blob, s?: AbortSignal) => {
      signal = s
      return new Promise<string>(() => {})
    })
    const { user, onCancel } = setup([pdf], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    expect(signal?.aborted).toBe(true)
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('ScanFlow: when a page fails', () => {
  it('offers to retake a photo with no music found, then carries on', async () => {
    const scanPage = fakeScanner((label) =>
      label === 'blurry.jpg#1' ? new ScanError('no-music') : pageXml(label),
    )
    const { user, onDone } = setup([photo('blurry.jpg'), photo('two.jpg')], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    expect(await screen.findByRole('heading', { name: "Murora couldn't find music on this photo" })).toBeInTheDocument()
    expect(screen.getByText('It may be blurry or too dark. Retake it with the page flat and in good light.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retake photo' }))
    await user.upload(screen.getByLabelText('Add a page'), photo('sharp.jpg'))

    expect(await screen.findByRole('heading', { name: 'Read 2 pages' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Start practising' }))
    const xml = await (onDone.mock.calls[0][0] as File).text()
    expect(xml.indexOf('sharp.jpg#1')).toBeLessThan(xml.indexOf('two.jpg#1'))
    expect(xml).not.toContain('blurry')
  })

  it('can remove a PDF page with no music, like a cover', async () => {
    const scanPage = fakeScanner((label) =>
      label === 'Aurora.pdf#1' ? new ScanError('no-music') : pageXml(label),
    )
    const { user } = setup([pdf], { pagesPerFile: 2, scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    expect(await screen.findByRole('heading', { name: "Murora couldn't find music on page 1" })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retake photo' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove this page' }))

    expect(await screen.findByRole('heading', { name: 'Read 1 page' })).toBeInTheDocument()
  })

  it('does not read a page twice after trying again', async () => {
    let down = true
    const scanPage = fakeScanner((label) =>
      label === 'Aurora.pdf#2' && down ? new ScanError('unavailable') : pageXml(label),
    )
    const { user } = setup([pdf], { pagesPerFile: 2, scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    expect(await screen.findByRole('heading', { name: "Murora couldn't reach the scanner" })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove this page' })).not.toBeInTheDocument()
    down = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('heading', { name: 'Read 2 pages' })).toBeInTheDocument()
    const labels = await Promise.all(vi.mocked(scanPage).mock.calls.map(([image]) => (image as Blob).text()))
    expect(labels).toEqual(['Aurora.pdf#1', 'Aurora.pdf#2', 'Aurora.pdf#2'])
  })

  it('explains other errors and offers to try again', async () => {
    const scanPage = fakeScanner(() => new ScanError('failed'))
    const { user } = setup([pdf], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    expect(await screen.findByRole('heading', { name: 'Something went wrong reading page 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('timeLeftText', () => {
  it('rounds to minutes from a minute up, and to 5 seconds below', () => {
    expect(timeLeftText(130)).toBe('About 2 min left')
    expect(timeLeftText(60)).toBe('About 1 min left')
    expect(timeLeftText(42)).toBe('About 45 s left')
    expect(timeLeftText(1)).toBe('About 5 s left')
  })
})

describe('ScanFlow: after a refresh', () => {
  it('comes back to the pages, in the order they were put in', async () => {
    const { user, unmount } = setup([pdf], { pagesPerFile: 3 })
    await screen.findByRole('heading', { name: '3 pages found in Aurora.pdf' })
    await user.click(screen.getByRole('button', { name: 'Remove page 1' }))
    fireEvent.keyDown(screen.getByLabelText(/^Page 2\./), { key: 'ArrowLeft' })

    const again = await refresh(unmount, 'pages')

    expect(await screen.findByRole('heading', { name: '2 pages found in Aurora.pdf' })).toBeInTheDocument()
    expect(again.preparePages).not.toHaveBeenCalled() // the PDF isn't opened again
    await again.user.click(screen.getByRole('button', { name: 'Read the music' }))
    await screen.findByRole('heading', { name: 'Read 2 pages' })
    const order = vi.mocked(again.scanPage).mock.calls.map(([image]) => image)
    expect(await Promise.all(order.map((image) => image.text()))).toEqual(['Aurora.pdf#3', 'Aurora.pdf#2'])
  })

  it('carries on reading, without reading a page twice', async () => {
    // The first page reads; the second never answers before the refresh
    const stuck = vi.fn(async (image: Blob) => {
      const label = await image.text()
      return label.endsWith('#1') ? pageXml(label) : new Promise<string>(() => {})
    })
    const { user, unmount } = setup([pdf], { pagesPerFile: 2, scanPage: stuck })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await screen.findByText('Page 2 of 2')
    await waitFor(async () => expect(Object.keys((await loadScan())!.results)).toEqual(['Aurora.pdf#1']))

    const scanPage = fakeScanner()
    await refresh(unmount, 'reading', scanPage)

    expect(await screen.findByRole('heading', { name: 'Read 2 pages' })).toBeInTheDocument()
    expect(scanPage).toHaveBeenCalledTimes(1)
    expect(await vi.mocked(scanPage).mock.calls[0][0].text()).toBe('Aurora.pdf#2')
  })

  it('comes back to the finished reading without reading again', async () => {
    const { user, unmount } = setup([pdf], { pagesPerFile: 2 })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await screen.findByRole('heading', { name: 'Read 2 pages' })

    const again = await refresh(unmount, 'ready')

    expect(await screen.findByRole('heading', { name: 'Read 2 pages' })).toBeInTheDocument()
    expect(again.scanPage).not.toHaveBeenCalled()
    await again.user.click(screen.getByRole('button', { name: 'Start practising' }))
    expect((again.onDone.mock.calls[0][0] as File).name).toBe('Aurora.musicxml')
  })

  it('comes back to "Check your music" with the fixes made so far', async () => {
    const scanPage = fakeScanner((label) => pageXml(label, 5)) // bar 1 too long
    const { user, unmount } = setup([photo('p.jpg')], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Check the bar' }))
    await user.click(screen.getByRole('button', { name: 'Done with this bar' }))
    await waitFor(async () => expect((await loadScan())?.review?.done).toHaveLength(1))

    await refresh(unmount, 'review')

    expect(await screen.findByRole('heading', { name: 'Check your music' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Done with this bar' })).not.toBeInTheDocument()
  })
})
