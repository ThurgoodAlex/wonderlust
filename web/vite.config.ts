import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// `WONDERLUST_LOCAL_API=1 npm run dev` talks to `npm run local -w infra` (sign-in, sync and share
// links without AWS); see infra/README.md.
const localApi = 'http://localhost:8787';

export default defineConfig({
  server: process.env.WONDERLUST_LOCAL_API
    ? { proxy: { '/api': localApi, '/s/': localApi, '/config.json': localApi } }
    : {},
  plugins: [
    react(),
    tailwindcss(),
    // The offline PWA (PRD US-021, M7). The app shell and map fonts are cached at install; city
    // packs and tile files are large, so they're cached per city when a trip opens
    // (src/offline/offline.ts), in the cache named below, and served from it here.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Wonderlust',
        short_name: 'Wonderlust',
        description:
          'Trip plans for solo travelers, built from real OpenStreetMap places. Works offline.',
        theme_color: '#1d1f21',
        background_color: '#e3e4e1',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,pbf,webmanifest}'],
        globIgnores: ['packs/**'],
        // MapLibre's bundle is over Workbox's 2 MB default.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Map tiles: read by range requests, answered from the whole cached file.
            urlPattern: /\/packs\/[^/]+\.pmtiles$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'wonderlust-city-files',
              rangeRequests: true,
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Packs: served from the cache at once, refreshed in the background when online.
            urlPattern: /\/packs\/[^/]+\.json$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'wonderlust-city-files',
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Place photos from Wikimedia Commons: kept once seen, so planned stops show them
            // offline. Capped so photos never crowd out the city files.
            urlPattern: /^https:\/\/(upload|thumb)\.wikimedia\.org\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'wonderlust-photos',
              cacheableResponse: { statuses: [200] },
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 60 * 60 * 24 * 180,
                purgeOnQuotaError: true,
              },
            },
          },
        ],
      },
    }),
  ],
});
