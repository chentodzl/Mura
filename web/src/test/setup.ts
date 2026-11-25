// Adds matchers like toBeInTheDocument() to every test
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Clear the page between tests so one test can't affect the next
afterEach(() => {
  cleanup()
})
