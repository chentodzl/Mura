import { db } from './db'

// The sheet that's open right now, kept so a refresh brings it back

export async function saveOpenSheet(file: File): Promise<void> {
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
