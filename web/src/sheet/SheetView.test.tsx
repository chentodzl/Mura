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

  it("starts new lines where the original file does, instead of packing bars to fit", async () => {
    render(<SheetView file={file} />)

    await waitFor(() => expect(osmdMock.create).toHaveBeenCalled())
    expect(osmdMock.create).toHaveBeenCalledWith(
      expect.objectContaining({ newSystemFromXML: true, newSystemFromNewPageInXML: true }),
    )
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
