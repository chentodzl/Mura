import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { scanDevServer } from './scanDevServer.ts'

// https://vite.dev/config/
export default defineConfig({
  // scanDevServer: reads PDFs and photos with homr on this computer during `npm run dev`
  plugins: [react(), scanDevServer()],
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
