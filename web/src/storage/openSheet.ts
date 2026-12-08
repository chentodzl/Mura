import type { ReviewState } from '../review/reviewState'
import { db } from './db'

// The sheet that's open right now, kept so a refresh brings it back. A scanned sheet
// keeps its original pages too (photos or PDF pages, in playing order), so the
// practice page can show them beside the scanned music, and its checking (the fixes,
// bar levels and how Mura first read it), so editing it later carries on from there.

export type OpenSheet = { file: File; pages: Blob[]; review?: ReviewState }

export async function saveOpenSheet(file: File, pages: Blob[] = [], review?: ReviewState): Promise<void> {
  const bytes = await file.arrayBuffer()
  const savedPages = await Promise.all(
    pages.map(async (page) => ({ type: page.type, bytes: await page.arrayBuffer() })),
  )
  await db.openSheet.put({ id: 'open', name: file.name, bytes, pages: savedPages, review, savedAt: Date.now() })
}

/** Saves an edit to the open sheet, keeping the pages it already has. */
export async function saveOpenSheetEdit(file: File, review: ReviewState): Promise<void> {
  const bytes = await file.arrayBuffer()
  // Written back whole: Dexie's update() would turn the stored page images into plain objects
  await db.transaction('rw', db.openSheet, async () => {
    const saved = await db.openSheet.get('open')
    if (saved) await db.openSheet.put({ ...saved, name: file.name, bytes, review, savedAt: Date.now() })
  })
}

export async function loadOpenSheet(): Promise<OpenSheet | null> {
  const saved = await db.openSheet.get('open')
  if (!saved) return null
  // Sheets saved before pages (or the checking) were kept have none
  const pages = (saved.pages ?? []).map((page) => new Blob([page.bytes], { type: page.type }))
  return { file: new File([saved.bytes], saved.name), pages, review: saved.review }
}

export async function clearOpenSheet(): Promise<void> {
  await db.openSheet.delete('open')
}
