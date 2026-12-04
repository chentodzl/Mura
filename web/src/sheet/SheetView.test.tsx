import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeOpenSheetMusicDisplay, osmdMock } from '../test/mockOsmd'
import { SheetView } from './SheetView'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))

const file = new File(['<score-partwise/>'], 'scale.musicxml')

describe('SheetView', () => {
  beforeEach(() => {
    osmdMock.reset()
  })

  it('shows loading, then loads and draws the file', async () => {
    render(<SheetView file={file} />)
    expect(screen.getByText('Loading sheet music…')).toBeInTheDocument()

    await waitFor(() => expect(osmdMock.render).toHaveBeenCalled())
    expect(osmdMock.load).toHaveBeenCalledWith(file, 'scale.musicxml')
    expect(screen.queryByText('Loading sheet music…')).not.toBeInTheDocument()
  })

  it("starts new lines and pages where the original file does, instead of packing bars to fit", async () => {
    render(<SheetView file={file} />)

    await waitFor(() => expect(osmdMock.create).toHaveBeenCalled())
    expect(osmdMock.create).toHaveBeenCalledWith(
      expect.objectContaining({ newSystemFromXML: true, newPageFromXML: true }),
    )
  })

  it('fits the lines again when the screen changes width', async () => {
    let width = 800
    const spy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
    try {
      const { unmount } = render(<SheetView file={file} />)
      await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(1))
      expect(osmdMock.create).toHaveBeenCalledWith(expect.objectContaining({ autoResize: false }))

      width = 600
      window.dispatchEvent(new Event('resize'))
      await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(2))

      unmount() // stops watching
      width = 700
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(osmdMock.render).toHaveBeenCalledTimes(2)
    } finally {
      spy.mockRestore()
    }
  })

  it('keeps a page turn only a little bigger than a line break, not a paper-sized gap', async () => {
    render(<SheetView file={file} />)
    await waitFor(() => expect(osmdMock.load).toHaveBeenCalled())

    expect(osmdMock.rules.PageTopMargin).toBeLessThan(5)
    expect(osmdMock.rules.PageBottomMargin).toBe(0)
  })

  it('shows the "3" on every triplet, like the printed exercise', async () => {
    render(<SheetView file={file} />)
    await waitFor(() => expect(osmdMock.load).toHaveBeenCalled())

    // OSMD's own rule hides it after two alike in a row
    expect(osmdMock.rules.TupletNumberLimitConsecutiveRepetitions).toBe(false)
  })

  it('labels the pages each time the sheet is drawn', async () => {
    render(<SheetView file={file} />)
    await waitFor(() => expect(osmdMock.create).toHaveBeenCalled())

    // Pretend OSMD drew two pages, then told us it finished
    const sheet = screen.getByTestId('sheet-music')
    for (const n of [1, 2]) {
      const page = document.createElement('div')
      page.id = `osmdCanvasPage${n}`
      sheet.append(page)
    }
    const { onRender } = osmdMock.create.mock.calls[0][0] as { onRender: () => void }
    onRender()

    expect(screen.getByText('Page 1')).toBeInTheDocument()
    expect(screen.getByText('Page 2')).toBeInTheDocument()
  })

  it('shows an error when the file cannot be read', async () => {
    osmdMock.load.mockRejectedValue(new Error('not MusicXML'))
    render(<SheetView file={file} />)

    expect(await screen.findByRole('alert')).toHaveTextContent("couldn't read this file")
    expect(osmdMock.render).not.toHaveBeenCalled()
  })

  it('reports when the sheet is drawn', async () => {
    const onReady = vi.fn()
    const onError = vi.fn()
    render(<SheetView file={file} onReady={onReady} onError={onError} />)

    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1))
    expect(onError).not.toHaveBeenCalled()
  })

  it("passes on the sheet's beats per bar from its time signature", async () => {
    const onReady = vi.fn()
    render(<SheetView file={file} onReady={onReady} />)

    // The fake sheet is in 3/4
    await waitFor(() => expect(onReady).toHaveBeenCalledWith({ beatsPerBar: 3 }))
  })

  it('reports when the file cannot be read', async () => {
    osmdMock.load.mockRejectedValue(new Error('not MusicXML'))
    const onReady = vi.fn()
    const onError = vi.fn()
    render(<SheetView file={file} onReady={onReady} onError={onError} />)

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    expect(onReady).not.toHaveBeenCalled()
  })

  it('cleans up the drawing when it goes away', async () => {
    const { unmount } = render(<SheetView file={file} />)
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalled())

    unmount()
    expect(osmdMock.destroy).toHaveBeenCalled()
  })
})
