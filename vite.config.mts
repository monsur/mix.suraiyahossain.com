import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import svgr from 'vite-plugin-svgr'
import { sentryVitePlugin } from "@sentry/vite-plugin"
import { createHash } from 'node:crypto'

// Injects a Content-Security-Policy into the production build only (the dev
// server needs inline scripts for React Fast Refresh). Inline scripts, such as
// the gtag bootstrap, are allowed by hash so no 'unsafe-inline' is needed.
function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
          .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
        const csp = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')} https://www.googletagmanager.com`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com",
          "font-src 'self' data:",
          "media-src 'self' https://s3.amazonaws.com",
          "connect-src 'self' https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://*.g.doubleclick.net https://www.google.com https://www.googletagmanager.com",
          "worker-src 'self' blob:",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
        return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
      },
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    svgr(),
    react(),
    cspPlugin(),
    // Upload source maps to Sentry for better error tracking
    // Only run when SENTRY_AUTH_TOKEN is available (production builds)
    process.env.SENTRY_AUTH_TOKEN && sentryVitePlugin({
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      sourcemaps: {
        assets: './build/**',
        filesToDeleteAfterUpload: ['./build/**/*.map'],
      },
      release: {
        name: process.env.SENTRY_RELEASE || `${Date.now()}`,
        deploy: {
          env: 'production',
        },
      },
    }),
  ].filter(Boolean),
  build: {
    outDir: 'build',
    // Enable source maps for Sentry
    sourcemap: true,
  },
  // For custom domain, base is '/'
  base: '/',
})
