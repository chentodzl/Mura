import Dexie, { type EntityTable } from 'dexie'

// The sheet that's open right now, kept in the browser's own storage (IndexedDB)
// so a refresh brings it back. It stays on this device and is never uploaded.
type SavedSheet = {
  id: 'open' // only one open sheet for now; a list of saved sheets can come later
  name: string
  bytes: ArrayBuffer
  savedAt: number
}

const db = new Dexie('murora') as Dexie & {
  openSheet: EntityTable<SavedSheet, 'id'>
}
db.version(1).stores({ openSheet: 'id' })

export async function saveOpenSheet(file: File): Promise<void> {
  // Stored as raw bytes, which every browser's storage handles (older Safari struggles with files)
  const bytes = await file.arrayBuffer()
  await db.openSheet.put({ id: 'open', name: file.name, bytes, savedAt: Date.now() })
}

export async function loadOpenSheet(): Promise<File | null> {
  const saved = await db.openSheet.get('open')
  return saved ? new File([saved.bytes], saved.name) : null
}

export async function clearOpenSheet(): Promise<void> {
  await db.openSheet.delete('open')
}
