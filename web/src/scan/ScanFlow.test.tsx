import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PageError, type PreparedPage } from './pages'
import { ScanError, type ScanPage } from './scanClient'
import { ScanFlow } from './ScanFlow'
import { FakeOpenSheetMusicDisplay } from '../test/mockOsmd'
import { loadScan, type SavedScan } from '../storage/scanProgress'
import { finishReview, type ReviewState } from '../review/reviewState'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))
import { timeLeftText } from './progress'

// One bar of 4/4 from the "scanner"; `beats` < 4 makes a bar Mura is unsure about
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
      "Mura can't open this photo. Try a JPG or PNG photo.",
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
    expect(screen.getByText('1 bar')).toBeInTheDocument() // Mura is unsure about…
    const rhythm = within(screen.getByRole('region', { name: 'Rhythm' }))
    expect(rhythm.getByRole('heading', { name: 'Bar where the notes don’t add up' })).toBeInTheDocument()
    expect(
      rhythm.getByText(
        'Mura probably misread a note’s length. Fix the rhythm in this bar, or Mura will only listen for the pitch in it.',
      ),
    ).toBeInTheDocument()
    expect(rhythm.getByRole('button', { name: 'Fix the rhythm' })).toBeInTheDocument()
    // Nothing more important to check, so practising is the main choice
    expect(screen.queryByRole('region', { name: 'Check first' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start practising' })).toBeInTheDocument()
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

  it('hands back the original pages too, in playing order, and the checking', async () => {
    const { user, onDone } = setup([pdf], { pagesPerFile: 2 })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Start practising' }))

    const pages = onDone.mock.calls[0][1] as Blob[]
    expect(await Promise.all(pages.map((page) => page.text()))).toEqual(['Aurora.pdf#1', 'Aurora.pdf#2'])
    // And its checking, so editing it later carries on from there
    const review = onDone.mock.calls[0][2] as ReviewState
    expect(await (onDone.mock.calls[0][0] as File).text()).toBe(await finishReview(review, 'Aurora').text())
    expect(review.start).toBeDefined()
  })

  it('opens the review screen to check the unsure bars, and back again', async () => {
    const scanPage = fakeScanner((label) => pageXml(label, 5)) // bar 1 too long
    const { user } = setup([photo('p.jpg')], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Fix the rhythm' }))

    expect(screen.getByRole('heading', { name: 'Check your music' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bar 1 · notes don’t add up' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /back/i }))
    expect(screen.getByRole('heading', { name: 'Read 1 page' })).toBeInTheDocument()
  })

  it('tells the player which bars Mura fixed itself, and lets them review the fixes', async () => {
    // 2/4 at 8 steps a quarter: bar 2's eight "32nds" fill only 1 beat; as 16ths they fill 2
    const n = (type: string, duration: number) =>
      `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`
    const page = (label: string) =>
      `<score-partwise><part id="P1"><measure number="1"><attributes><divisions>8</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>${n('eighth', 4).repeat(4)}<!-- ${label} --></measure><measure number="2">${n('32nd', 1).repeat(8)}</measure><measure number="3">${n('eighth', 4).repeat(4)}</measure></part></score-partwise>`
    const { user } = setup([photo('p.jpg')], { scanPage: fakeScanner(page) })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    // Nothing left to be unsure about
    expect(await screen.findByText(/Mura is sure about every bar\./)).toBeInTheDocument()
    const card = within(screen.getByRole('region', { name: 'Fixed by Mura' }))
    expect(card.getByRole('heading', { name: 'Mura fixed 1 bar itself' })).toBeInTheDocument()
    expect(card.getByText('It thinks it misread some note lengths in it.')).toBeInTheDocument()

    await user.click(card.getByRole('button', { name: 'Review the fixes' }))
    expect(screen.getByRole('heading', { name: 'Bar 2 · fixed by Mura' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next bar' }))
    await user.click(screen.getByRole('button', { name: /back/i }))
    expect(screen.queryByRole('region', { name: 'Fixed by Mura' })).not.toBeInTheDocument() // all looked at
  })

  it('offers to check a single long rest', async () => {
    const rest = '<note><rest measure="yes"/><duration>4</duration></note>'
    const page = (label: string) =>
      `<score-partwise><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><measure-style><multiple-rest>2</multiple-rest></measure-style></attributes>${rest}<!-- ${label} --></measure><measure number="2">${rest}</measure></part></score-partwise>`
    const { user } = setup([photo('p.jpg')], { scanPage: fakeScanner(page) })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    const first = within(await screen.findByRole('region', { name: 'Check first' }))
    await user.click(first.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('heading', { name: 'Bar 1 · a rest for 2 bars' })).toBeInTheDocument()
  })

  it('practising without fixing the rhythm checks those bars for pitch only', async () => {
    const scanPage = fakeScanner((label) => pageXml(label, 5)) // bar 1 too long
    const { user, onDone } = setup([photo('p.jpg')], { scanPage })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    await user.click(await screen.findByRole('button', { name: 'Start practising' }))

    const xml = await (onDone.mock.calls[0][0] as File).text()
    expect(xml).toContain('<miscellaneous-field name="mura-bar-checks">1:pitch-only</miscellaneous-field>')
  })

  it('says when Mura is sure about every bar', async () => {
    const { user } = setup([photo('p.jpg')])
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))
    expect(await screen.findByText(/Mura is sure about every bar\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Check/ })).not.toBeInTheDocument()
  })

  it('puts long rests and clefs first, then groups the bars that don’t add up', async () => {
    // A 2-bar rest, a bar too long, one bar in bass clef among treble, and two fine bars
    const note = (beats = 4) => `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${beats}</duration></note>`
    const rest = '<note><rest measure="yes"/><duration>4</duration></note>'
    const clef = (sign: string, line: number) => `<attributes><clef><sign>${sign}</sign><line>${line}</line></clef></attributes>`
    const page = (label: string) =>
      `<score-partwise><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef><measure-style><multiple-rest>2</multiple-rest></measure-style></attributes>${rest}<!-- ${label} --></measure><measure number="2">${rest}</measure><measure number="3">${note(5)}</measure><measure number="4">${clef('F', 4)}${note()}</measure><measure number="5">${clef('G', 2)}${note()}</measure><measure number="6">${note()}</measure></part></score-partwise>`
    const { user } = setup([photo('p.jpg')], { scanPage: fakeScanner(page) })
    await user.click(await screen.findByRole('button', { name: 'Read the music' }))

    const first = within(await screen.findByRole('region', { name: 'Check first' }))
    expect(first.getByRole('heading', { name: 'Long rest' })).toBeInTheDocument()
    expect(first.getByText('Confirm the number of bars in this rest is right.')).toBeInTheDocument()
    expect(first.getByRole('heading', { name: 'Clef' })).toBeInTheDocument()
    expect(first.getByText('Bar 4 was read in bass clef.')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Rhythm' })).getByRole('heading', { name: 'Bar where the notes don’t add up' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Skip and start practising' })).toBeInTheDocument()

    // Checking the first group steps through the rest and the clef only
    await user.click(first.getByRole('button', { name: 'Check these 2' }))
    expect(screen.getByRole('heading', { name: 'Bar 1 · a rest for 2 bars' })).toBeInTheDocument()
    expect(screen.getByText('Bar 1 · 1 of 2 to check')).toBeInTheDocument()
    const panel = within(screen.getByRole('region', { name: 'Check this bar' }))
    await user.click(panel.getByRole('button', { name: 'Done' })) // the count is right
    expect(screen.getByRole('heading', { name: 'Bar 4 · bass clef?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change to treble clef' }))
    expect(screen.getByRole('heading', { name: 'All 2 items checked' })).toBeInTheDocument()

    // Back on the ready screen, only the rhythm is left
    await user.click(screen.getByRole('button', { name: /back/i }))
    expect(screen.queryByRole('region', { name: 'Check first' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Rhythm' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start practising' })).toBeInTheDocument()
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

    expect(await screen.findByRole('heading', { name: "Mura couldn't find music on this photo" })).toBeInTheDocument()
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

    expect(await screen.findByRole('heading', { name: "Mura couldn't find music on page 1" })).toBeInTheDocument()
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

    expect(await screen.findByRole('heading', { name: "Mura couldn't reach the scanner" })).toBeInTheDocument()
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
    await user.click(await screen.findByRole('button', { name: 'Fix the rhythm' }))
    await user.click(screen.getByRole('button', { name: 'Next bar' }))
    await waitFor(async () => expect((await loadScan())?.review?.done).toHaveLength(1))

    await refresh(unmount, 'review')

    expect(await screen.findByRole('heading', { name: 'Check your music' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next bar' })).not.toBeInTheDocument()
  })
})
