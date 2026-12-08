import Dexie, { type EntityTable } from 'dexie'
import type { PageSource } from '../scan/pages'
import type { ReviewState } from '../review/reviewState'

// Mura's storage in the browser (IndexedDB). Everything stays on this device and is
// never uploaded. Files are kept as raw bytes, which every browser's storage handles
// (older Safari struggles with files).

// The sheet that's open right now
export type SavedSheet = {
  id: 'open' // only one open sheet for now; a list of saved sheets can come later
  name: string
  bytes: ArrayBuffer
  pages?: { type: string; bytes: ArrayBuffer }[] // a scanned sheet's original pages
  review?: ReviewState // a scanned sheet's checking, so editing it later carries on from there
  savedAt: number
}

// A PDF or photos part way through being brought in (scanned and checked)
export type SavedScanProgress = {
  id: 'current'
  fileName: string
  step: 'pages' | 'reading' | 'ready' | 'review'
  order: string[] // page ids, in playing order
  results: Record<string, string> // page id → MusicXML read so far
  review: ReviewState | null
  savedAt: number
}

// One page image of that scan (kept apart, so saving each fix doesn't rewrite the images)
export type SavedScanPage = {
  id: string
  source: PageSource
  type: string
  bytes: ArrayBuffer
}

export const db = new Dexie('mura') as Dexie & {
  openSheet: EntityTable<SavedSheet, 'id'>
  scanProgress: EntityTable<SavedScanProgress, 'id'>
  scanPages: EntityTable<SavedScanPage, 'id'>
}
db.version(1).stores({ openSheet: 'id' })
db.version(2).stores({ openSheet: 'id', scanProgress: 'id', scanPages: 'id' })
