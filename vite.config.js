import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/ckan': {
        target: 'https://data.chhs.ca.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/ckan/, '/api/3/action'),
      },
    },
  },
})
