import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

/**
 * The app has two addresses, / and /privacy (PRD-next Part 4). The host serves privacy.html
 * at /privacy (vercel.json cleanUrls) and 404.html, with a 404 status, at any other address.
 * Both are the same page as index.html: the app looks at the address to decide what to show.
 */
function pages(): Plugin {
  return {
    name: 'rok-pages',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html']
      if (html?.type !== 'asset') return
      for (const fileName of ['privacy.html', '404.html']) this.emitFile({ type: 'asset', fileName, source: html.source })
    },
    // `vite preview` does the same as the host, so the 404 status can be tested.
    configurePreviewServer(server) {
      return () =>
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? '/').split('?')[0]
          if (req.method !== 'GET' || /\.[a-z0-9]+$/i.test(path)) return next()
          res.statusCode = 404
          res.setHeader('Content-Type', 'text/html')
          res.end(readFileSync(resolve(server.config.root, server.config.build.outDir, '404.html')))
        })
    },
  }
}

export default defineConfig(({ isPreview }) => ({
  // Preview serves /privacy from privacy.html and nothing else as the app, like the host.
  appType: isPreview ? 'mpa' : 'spa',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    pages(),
    tailwindcss(),
    // Offline and install (PRD F10). The whole app is precached, so opening it never waits
    // for the network. src/app/offline.ts registers the worker and applies an update only
    // when the app comes back to the front with no workout open, never mid-session.
    VitePWA({
      injectRegister: false,
      registerType: 'prompt',
      manifest: {
        name: 'Rok',
        short_name: 'Rok',
        description: 'Gym and bouldering tracker',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#e6ecf3',
        theme_color: '#e6ecf3',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        // The same page as index.html, so not needed offline.
        globIgnores: ['404.html', 'privacy.html'],
        navigateFallback: '/index.html',
        // Offline, only the app's own addresses open it. Any other address goes to the host,
        // which answers Page not found with a 404 status.
        navigateFallbackAllowlist: [/^\/(index\.html)?(\?.*)?$/, /^\/privacy\/?(\?.*)?$/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: { modulePreload: { polyfill: false } },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
}))
