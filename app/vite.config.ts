import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Builds into ../mommys-map/docs so GitHub Pages can serve it from the /docs folder.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: '../mommys-map/docs', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
})
