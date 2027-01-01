import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = 'http://127.0.0.1:8000'
export default defineConfig({
  plugins: [react()],
  build: { assetsInlineLimit: 0 }, // the security policy allows no inline fonts
  server: { proxy: { '/api': { target: api, ws: true }, '/media': api } },
})
