import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Tünel servisleri (ngrok / localtunnel) ile mobil testlere izin ver.
  // Başındaki nokta tüm subdomain'leri kapsar.
  server: {
    host: true, // ağdaki cihazlardan erişime izin ver
    allowedHosts: [
      '.ngrok-free.app',
      '.ngrok-free.dev',
      '.ngrok.io',
      '.loca.lt',
    ],
  },
  // Production build sertleştirme:
  //   - sourcemap kapalı (DevTools orijinal koda dönüştüremesin)
  //   - console.log ve debugger ifadeleri minify sırasında atılır
  build: {
    sourcemap: false,
    minify: 'esbuild',
  },
  esbuild: {
    drop: ['console', 'debugger'],
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['project.png'], // public klasöründeki statik dosyaların
      manifest: {
        name: 'Çankaya Logo Avı Bahar Şenliği',
        short_name: 'Project Bee',
        description: 'Bahar Şenliği Logo Avı - Arı Radarı',
        theme_color: '#121212',
        background_color: '#121212',
        display: 'standalone',
        orientation: 'portrait', // Sadece dikey modda çalışmaya zorlar (Kamera için iyi)
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
        devOptions: {
        enabled: false // Geliştirme aşamasında PWA'yı kapatalım (reloading sorunlarını önlemek için)
      }
    })
  ]
})