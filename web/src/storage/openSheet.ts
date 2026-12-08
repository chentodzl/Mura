import { db } from './db'

// The sheet that's open right now, kept so a refresh brings it back. A scanned sheet
// keeps its original pages too (photos or PDF pages, in playing order), so the
// practice page can show them beside the scanned music.

export type OpenSheet = { file: File; pages: Blob[] }

export async function saveOpenSheet(file: File, pages: Blob[] = []): Promise<void> {
  const bytes = await file.arrayBuffer()
  const savedPages = await Promise.all(
    pages.map(async (page) => ({ type: page.type, bytes: await page.arrayBuffer() })),
  )
  await db.openSheet.put({ id: 'open', name: file.name, bytes, pages: savedPages, savedAt: Date.now() })
}

export async function loadOpenSheet(): Promise<OpenSheet | null> {
  const saved = await db.openSheet.get('open')
  if (!saved) return null
  // Sheets saved before pages were kept have none
  const pages = (saved.pages ?? []).map((page) => new Blob([page.bytes], { type: page.type }))
  return { file: new File([saved.bytes], saved.name), pages }
}

export async function clearOpenSheet(): Promise<void> {
  await db.openSheet.delete('open')
}
