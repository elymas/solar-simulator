import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// PWA install + offline shell (SPEC-PWA-001). vite-plugin-pwa generates the
// manifest and the Workbox service worker; both automatically respect the
// `base` below (REQ-PWA-106), and `cleanupOutdatedCaches` + autoUpdate's
// skipWaiting/clientsClaim (plugin defaults) purge stale caches on activate
// (REQ-PWA-108).
export default defineConfig({
  base: '/solar-simulator/',
  build: {
    rollupOptions: {
      output: {
        // Keep the stable Three.js modules cacheable across story updates.
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core';
          if (id.includes('/node_modules/three/')) return 'three-renderer';
        },
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      // The glob includes all PNGs. The plugin always adds its own manifest.
      includeManifestIcons: false,
      manifest: {
        name: '태양계 탐험',
        short_name: '태양계',
        description: '태양계와 이웃별을 탐험하고, 이야기를 들으며 크기와 빛을 비교해요.',
        lang: 'ko',
        display: 'standalone',
        background_color: '#0a0a0f',
        theme_color: '#0a0a0f',
        start_url: '/solar-simulator/',
        scope: '/solar-simulator/',
        icons: [
          { src: 'icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-icon-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Default glob is {js,css,html} only — widen it to also precache the
        // texture set, icons and self-hosted font woff2 files (REQ-PWA-104). Largest asset is ~1.1MB, under Workbox's
        // 2MiB default maximumFileSizeToCacheInBytes, so that stays default.
        //
        // mp3/json bring in the pre-recorded narration (scripts/build-tts.mjs)
        // and its manifest. They are precached rather than runtime-cached on
        // purpose: the recorded Korean voice IS the narration this app was tuned
        // for, and leaving it to a runtime fetch would mean the first offline
        // visit to any body falls back to the device voice instead.
        globPatterns: ['**/*.{js,css,html,png,jpg,jpeg,webp,svg,woff2,mp3,json}'],
        runtimeCaching: [
          {
            // Opt-in OpenSky snapshot. Never cache aircraft positions offline.
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\/elymas\/solar-simulator\/flight-data\/flights\.json/,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
});
