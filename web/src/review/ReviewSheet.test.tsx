import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeOpenSheetMusicDisplay, osmdMock } from '../test/mockOsmd'
import { ReviewSheet } from './ReviewSheet'

vi.mock('opensheetmusicdisplay', () => ({
  OpenSheetMusicDisplay: FakeOpenSheetMusicDisplay,
}))

const XML = '<score-partwise><part-list/><part id="P1"><measure number="1"/></part></score-partwise>'

function setup(xml = XML) {
  const onBarTap = vi.fn()
  const onNoteTap = vi.fn()
  const props = {
    marks: new Map(),
    selectedBars: [],
    labels: new Map(),
    selectedNote: null,
    onBarTap,
    onNoteTap,
  }
  const view = render(<ReviewSheet xml={xml} {...props} />)
  return { ...view, props, onBarTap, onNoteTap }
}

describe('ReviewSheet', () => {
  beforeEach(() => {
    osmdMock.reset()
  })

  it('draws the music like the sheet page, line and page breaks included', async () => {
    setup()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalled())
    expect(osmdMock.load).toHaveBeenCalledWith(XML)
    expect(osmdMock.create).toHaveBeenCalledWith(
      expect.objectContaining({ newSystemFromXML: true, newPageFromXML: true, drawTitle: true }),
    )
    expect(osmdMock.rules).toMatchObject({
      PageTopMargin: 1,
      PageBottomMargin: 0,
      TupletNumberLimitConsecutiveRepetitions: false, // every triplet shows its 3
    })
  })

  it('draws again after an edit, with the same drawing', async () => {
    const { rerender, props } = setup()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(1))
    const edited = XML.replace('<measure number="1"/>', '<measure number="1"><note/></measure>')
    rerender(<ReviewSheet xml={edited} {...props} />)

    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(2))
    expect(osmdMock.load).toHaveBeenLastCalledWith(edited)
    expect(osmdMock.create).toHaveBeenCalledTimes(1)
  })

  it('fits the lines again when the screen changes width, but not while hidden', async () => {
    let width = 800
    const spy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
    const resize = async (to: number) => {
      width = to
      window.dispatchEvent(new Event('resize'))
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    try {
      const { rerender, props } = setup()
      await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(1))
      expect(osmdMock.create).toHaveBeenCalledWith(expect.objectContaining({ autoResize: false }))

      await resize(600)
      expect(osmdMock.render).toHaveBeenCalledTimes(2)

      rerender(<ReviewSheet xml={XML} {...props} visible={false} />)
      await resize(700)
      expect(osmdMock.render).toHaveBeenCalledTimes(2) // OSMD can't lay out hidden music
      rerender(<ReviewSheet xml={XML} {...props} visible />)
      await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(3))
    } finally {
      spy.mockRestore()
    }
  })

  it('keeps its drawing while hidden, so showing it again needs no redraw', async () => {
    const { rerender, props } = setup()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(1))

    rerender(<ReviewSheet xml={XML} {...props} visible={false} />)
    rerender(<ReviewSheet xml={XML} {...props} visible />)

    expect(osmdMock.render).toHaveBeenCalledTimes(1)
    expect(osmdMock.destroy).not.toHaveBeenCalled()
  })

  it('draws a fix made while hidden once it shows again', async () => {
    const { rerender, props } = setup()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(1))
    const edited = XML.replace('<measure number="1"/>', '<measure number="1"><note/></measure>')

    rerender(<ReviewSheet xml={edited} {...props} visible={false} />)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(osmdMock.render).toHaveBeenCalledTimes(1) // OSMD can't lay out hidden music

    rerender(<ReviewSheet xml={edited} {...props} visible />)
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalledTimes(2))
    expect(osmdMock.load).toHaveBeenLastCalledWith(edited)
  })

  it('a tap on a marked note picks that note', async () => {
    const { onNoteTap, onBarTap } = setup()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalled())
    // What readLayout does to a drawn note
    const head = document.createElement('span')
    head.setAttribute('data-note', '0:3:2')
    screen.getByTestId('review-music').appendChild(head)

    await userEvent.setup().click(head)
    expect(onNoteTap).toHaveBeenCalledWith({ part: 0, bar: 3, index: 2 })
    expect(onBarTap).not.toHaveBeenCalled()
  })

  it('says so when the music can’t be drawn', async () => {
    osmdMock.load.mockRejectedValue(new Error('bad file'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent("Murora couldn't draw this music.")
  })

  it('stops the drawing when the screen closes', async () => {
    const { unmount } = setup()
    await waitFor(() => expect(osmdMock.render).toHaveBeenCalled())
    unmount()
    expect(osmdMock.destroy).toHaveBeenCalled()
  })
})
