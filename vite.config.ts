import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // three.js alone is ~600 kB minified and the game needs all of it before the first frame, so splitting
  // it out would not speed up startup; warn only when the single bundle grows past this.
  build: { chunkSizeWarningLimit: 900 },
})
