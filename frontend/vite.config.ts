/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Content-Security-Policy for the production build.
 *
 * Injected only for `vite build`: the dev server needs inline scripts for hot reload.
 * A <meta> CSP cannot set `frame-ancestors`; also send these headers (plus
 * X-Content-Type-Options, Referrer-Policy and Strict-Transport-Security) from the
 * server that hosts the built files. See README.md.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

function contentSecurityPolicy(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  }
}

// Where the dev server forwards /api requests. Not prefixed with VITE_, so it is never
// bundled into the browser code.
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8000'

export default defineConfig({
  plugins: [react(), contentSecurityPolicy()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    // The browser talks only to this server, so the session cookie and CSRF token
    // are same-origin and no CORS configuration is needed.
    // Do not set changeOrigin: Django's CSRF check compares the Origin header
    // with the Host header, and they must both stay "localhost:5173".
    proxy: { '/api': { target: apiTarget } },
  },
  build: {
    sourcemap: false, // do not ship source code to the browser
    assetsInlineLimit: 0, // never inline assets as data: URIs (keeps the CSP strict)
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})
