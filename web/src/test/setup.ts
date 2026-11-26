// Adds matchers like toBeInTheDocument() to every test
import '@testing-library/jest-dom/vitest'
// A stand-in for the browser's storage (IndexedDB), which the test page doesn't have
import 'fake-indexeddb/auto'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { resetSettings } from '../settings/settings'
import { clearOpenSheet } from '../storage/openSheet'

// Clear the page and saved sheet between tests so one test can't affect the next
afterEach(async () => {
  cleanup()
  await clearOpenSheet()
  localStorage.clear()
  resetSettings()
})
