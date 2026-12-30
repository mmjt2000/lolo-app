import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  server: {
    allowedHosts: true,
    proxy: {
      '/api': 'http://localhost:8000',
      '/ws': { target: 'ws://localhost:8000', ws: true },
    },
  },

    plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'LOLO - Tu viaje, más fácil',
        short_name: 'LOLO',
        theme_color: '#0B3D1E',
        background_color: '#0B3D1E',
        display: 'standalone',
        icons: [
          { src: '/lolo-icon.svg', sizes: 'any', type: 'image/svg+xml' }
        ]
      }
    })
  ],
})
