import { describe, expect, it } from 'vitest'
import { db } from './db'
import { startReview } from '../review/reviewState'
import { clearOpenSheet, loadOpenSheet, saveOpenSheet, saveOpenSheetEdit } from './openSheet'

describe('open sheet storage', () => {
  it('has nothing saved at first', async () => {
    expect(await loadOpenSheet()).toBeNull()
  })

  it('gives back the same file after saving', async () => {
    await saveOpenSheet(new File(['<score-partwise/>'], 'scale.musicxml'))

    const saved = await loadOpenSheet()
    expect(saved?.file.name).toBe('scale.musicxml')
    expect(await saved?.file.text()).toBe('<score-partwise/>')
    expect(saved?.pages).toEqual([])
  })

  it('keeps a scanned sheet\'s original pages, in order', async () => {
    const pages = [new Blob(['one'], { type: 'image/jpeg' }), new Blob(['two'], { type: 'image/png' })]
    await saveOpenSheet(new File(['<score-partwise/>'], 'Aurora.musicxml'), pages)

    const saved = await loadOpenSheet()
    expect(saved?.pages.map((page) => page.type)).toEqual(['image/jpeg', 'image/png'])
    expect(await Promise.all(saved!.pages.map((page) => page.text()))).toEqual(['one', 'two'])
  })

  it('keeps a scanned sheet\'s checking, to edit it later', async () => {
    const review = startReview('<score-partwise><part id="P1"><measure number="1"/></part></score-partwise>')
    await saveOpenSheet(new File(['<a/>'], 'Aurora.musicxml'), [], review)

    expect((await loadOpenSheet())?.review).toEqual(review)
  })

  it('saves an edit without writing the pages again', async () => {
    const review = startReview('<score-partwise><part id="P1"><measure number="1"/></part></score-partwise>')
    await saveOpenSheet(new File(['<a/>'], 'Aurora.musicxml'), [new Blob(['page'], { type: 'image/jpeg' })], review)

    const edited = { ...review, done: ['rhythm-1'] }
    await saveOpenSheetEdit(new File(['<b/>'], 'Aurora.musicxml'), edited)

    const saved = await loadOpenSheet()
    expect(await saved?.file.text()).toBe('<b/>')
    expect(saved?.review?.done).toEqual(['rhythm-1'])
    expect(await saved?.pages[0].text()).toBe('page')
  })

  it('reads a sheet saved before pages were kept', async () => {
    await db.openSheet.put({ id: 'open', name: 'old.musicxml', bytes: new ArrayBuffer(0), savedAt: 0 })

    expect((await loadOpenSheet())?.pages).toEqual([])
  })

  it('keeps only the latest sheet', async () => {
    await saveOpenSheet(new File(['<a/>'], 'first.musicxml'))
    await saveOpenSheet(new File(['<b/>'], 'second.mxl'))

    expect((await loadOpenSheet())?.file.name).toBe('second.mxl')
  })

  it('forgets the sheet after clearing', async () => {
    await saveOpenSheet(new File(['<a/>'], 'first.musicxml'))
    await clearOpenSheet()

    expect(await loadOpenSheet()).toBeNull()
  })
})
