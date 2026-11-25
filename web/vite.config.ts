import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // OpenSheetMusicDisplay is ~1.5 MB on its own. It only loads when a sheet
    // is opened (see SheetView), so a big chunk here is expected.
    chunkSizeWarningLimit: 1600,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Let tests read real CSS (theme.test.ts checks the colours)
    css: true,
  },
})
