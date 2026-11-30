// Adds matchers like toBeInTheDocument() to every test
import '@testing-library/jest-dom/vitest'
// A stand-in for the browser's storage (IndexedDB), which the test page doesn't have
import 'fake-indexeddb/auto'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { resetSettings } from '../settings/settings'
import { clearOpenSheet } from '../storage/openSheet'
import { clearScan } from '../storage/scanProgress'

// The test page can't make links to in-memory files (page images), so fake them
if (typeof URL !== 'undefined' && !URL.createObjectURL) {
  let count = 0
  URL.createObjectURL = () => `blob:test/${(count += 1)}`
  URL.revokeObjectURL = () => {}
}

// Clear the page, saved sheet and saved scan between tests so one test can't affect the next
// (Tests of the dev server run without a browser page, so skip this there)
afterEach(async () => {
  if (typeof window === 'undefined') return
  cleanup()
  await clearOpenSheet()
  await clearScan()
  localStorage.clear()
  resetSettings()
})
