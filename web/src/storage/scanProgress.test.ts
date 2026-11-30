import { describe, expect, it } from 'vitest'
import { startReview } from '../review/reviewState'
import { db } from './db'
import { clearScan, loadScan, saveScanPages, saveScanProgress, type ScanProgress } from './scanProgress'

const page = (id: string, text: string) => ({ id, source: 'pdf' as const, image: new Blob([text], { type: 'image/jpeg' }) })

const progress = (extra: Partial<ScanProgress> = {}): ScanProgress => ({
  fileName: 'Aurora.pdf',
  step: 'pages',
  order: ['b', 'a'],
  results: {},
  review: null,
  ...extra,
})

describe('scan progress storage', () => {
  it('has nothing saved at first', async () => {
    expect(await loadScan()).toBeNull()
  })

  it('gives back the pages in playing order, with what was read', async () => {
    await saveScanPages([page('a', 'first'), page('b', 'second')])
    await saveScanProgress(progress({ step: 'reading', results: { b: '<score-partwise/>' } }))

    const saved = await loadScan()
    expect(saved).toMatchObject({ fileName: 'Aurora.pdf', step: 'reading', results: { b: '<score-partwise/>' } })
    expect(saved!.pages.map((p) => p.id)).toEqual(['b', 'a'])
    expect(await saved!.pages[0].image.text()).toBe('second')
    expect(saved!.pages[0].image.type).toBe('image/jpeg')
  })

  it('keeps the fixes made on "Check your music"', async () => {
    const review = startReview('<score-partwise><part id="P1"><measure number="1"/></part></score-partwise>')
    review.checks.bars.set(3, 'skip')
    await saveScanPages([page('a', 'x'), page('b', 'y')])
    await saveScanProgress(progress({ step: 'review', review }))

    const saved = await loadScan()
    expect(saved!.review!.checks.bars.get(3)).toBe('skip')
  })

  it('starts over when a page image is missing', async () => {
    await saveScanPages([page('a', 'x')])
    await saveScanProgress(progress())

    expect(await loadScan()).toBeNull()
  })

  it('forgets everything when cleared, even right after a save', async () => {
    void saveScanPages([page('a', 'x'), page('b', 'y')])
    void saveScanProgress(progress())
    await clearScan()

    expect(await loadScan()).toBeNull()
    expect(await db.scanPages.count()).toBe(0)
  })
})
