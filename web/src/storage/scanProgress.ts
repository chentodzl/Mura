// A scan in progress (the pages, what's been read, and the fixes on "Check your music"),
// kept so a refresh comes back to the same screen instead of starting over.

import type { PreparedPage } from '../scan/pages'
import { db, type SavedScanProgress } from './db'

export type ScanProgress = Omit<SavedScanProgress, 'id' | 'savedAt'>
export type SavedScan = ScanProgress & { pages: PreparedPage[] } // pages in playing order

// Saves run one after another, so clearing at the end can't be undone by a save
// that started just before it
let queue: Promise<unknown> = Promise.resolve()
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task)
  queue = run.catch(() => {})
  return run
}

export function saveScanPages(pages: PreparedPage[]): Promise<void> {
  return inTurn(async () => {
    const records = await Promise.all(
      pages.map(async (page) => ({
        id: page.id,
        source: page.source,
        type: page.image.type,
        bytes: await page.image.arrayBuffer(),
      })),
    )
    await db.scanPages.bulkPut(records)
  })
}

export function saveScanProgress(progress: ScanProgress): Promise<void> {
  return inTurn(async () => {
    await db.scanProgress.put({ ...progress, id: 'current', savedAt: Date.now() })
  })
}

export function loadScan(): Promise<SavedScan | null> {
  return inTurn(async () => {
    const saved = await db.scanProgress.get('current')
    if (!saved) return null
    const records = await db.scanPages.bulkGet(saved.order)
    // A missing page means the save was cut short: start over rather than show half a scan
    if (records.some((record) => !record)) return null
    const { id: _id, savedAt: _savedAt, ...progress } = saved
    const pages = records.map((record) => ({
      id: record!.id,
      source: record!.source,
      image: new Blob([record!.bytes], { type: record!.type }),
    }))
    return { ...progress, pages }
  })
}

export function clearScan(): Promise<void> {
  return inTurn(async () => {
    await db.transaction('rw', db.scanProgress, db.scanPages, async () => {
      await db.scanProgress.clear()
      await db.scanPages.clear()
    })
  })
}
