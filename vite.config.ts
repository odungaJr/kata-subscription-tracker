/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Kata ships as an installable, offline-first PWA. Nothing here talks to a server.
// `vite build --mode claude` makes the private claude.ai preview: relative paths, no service worker
// (the viewer's sandbox refuses them), output in dist-claude.
export default defineConfig(({ mode }) => ({
  base: mode === 'claude' ? './' : '/',
  build: mode === 'claude' ? { outDir: 'dist-claude' } : {},
  plugins: [
    react(),
    // The preview build has no service worker, so the register module becomes a no-op there.
    mode === 'claude' && {
      name: 'kata-no-sw',
      resolveId: (id: string) => (id === 'virtual:pwa-register' ? '\0kata-no-sw' : undefined),
      load: (id: string) => (id === '\0kata-no-sw' ? 'export const registerSW = () => async () => {};' : undefined),
    },
    mode !== 'claude' && VitePWA({
      registerType: 'prompt', // a new build waits for the user's tap instead of replacing code silently
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Kata: subscriptions on one receipt',
        short_name: 'Kata',
        description: 'Track every subscription, see what it really costs, and cut what you no longer use.',
        lang: 'en',
        theme_color: '#f4c21f',
        background_color: '#f4c21f',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Android share menu (and desktop Chromium): share an email's text or a receipt file to Kata.
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title', text: 'text', url: 'url',
            files: [{ name: 'receipt', accept: ['message/rfc822', '.eml', 'application/pdf', '.pdf', 'text/plain', '.txt', 'text/html', '.html'] }],
          },
        },
        // Desktop Chrome and Edge: "Open with Kata" for saved emails.
        file_handlers: [{ action: '/', accept: { 'message/rfc822': ['.eml'] } }],
      },
      workbox: {
        // pdf.js worker is large; precache it so imports work offline.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        importScripts: ['share-target-sw.js'], // receives shared receipts (see public/share-target-sw.js)
      },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
}));
