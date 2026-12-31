import { defineConfig, loadEnv, type Plugin } from 'vite'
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
          "object-src 'none'",
          "frame-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
          'upgrade-insecure-requests',
        ].join('; ')
        return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
      },
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode, command }) => {
  // Vite only exposes VITE_* variables from .env to the app. This config also
  // needs the (secret) SENTRY_* ones, so load every variable from .env files.
  // Variables set in the real shell environment take precedence.
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }

  // Source maps are generated only for a deploy (`npm run deploy` sets
  // SENTRY_UPLOAD=1 via its predeploy script), where they are uploaded to Sentry
  // and then deleted from the build. Ordinary builds (local preview, E2E runs)
  // skip them entirely: they would only end up published with the site, and we
  // don't want a Sentry release created for every local build.
  const isDeployBuild = command === 'build' && env.SENTRY_UPLOAD === '1'
  if (isDeployBuild && !env.SENTRY_AUTH_TOKEN) {
    throw new Error(
      'Deploy build needs SENTRY_AUTH_TOKEN (with SENTRY_ORG and SENTRY_PROJECT) in .env ' +
        'so source maps can be uploaded. Without it Sentry stack traces would be minified.'
    )
  }
  const uploadSourceMaps = isDeployBuild
  if (command === 'build') {
    console.log(
      uploadSourceMaps
        ? '[sentry] Deploy build: source maps will be uploaded to Sentry, then removed from the build.'
        : '[sentry] Regular build: no source maps, nothing uploaded (`npm run deploy` uploads them).'
    )
  }

  return {
    plugins: [
      svgr(),
      react(),
      cspPlugin(),
      // Upload source maps to Sentry for readable stack traces.
      uploadSourceMaps && sentryVitePlugin({
        // By default an upload failure (bad token, offline, ...) is only logged
        // and the build "succeeds" with unreadable traces. Fail the build
        // instead, so `npm run deploy` stops rather than publishing a release
        // Sentry can't read.
        errorHandler: (err) => {
          throw err
        },
        // No build analytics sent to Sentry.
        telemetry: false,
        org: env.SENTRY_ORG,
        project: env.SENTRY_PROJECT,
        authToken: env.SENTRY_AUTH_TOKEN,
        sourcemaps: {
          assets: './build/**',
          // Remove every .map from the build, so none is ever published.
          delete: true,
        },
        release: {
          name: env.SENTRY_RELEASE || `${Date.now()}`,
          deploy: {
            env: 'production',
          },
        },
      }),
    ].filter(Boolean),
    build: {
      outDir: 'build',
      sourcemap: uploadSourceMaps,
    },
    // For custom domain, base is '/'
    base: '/',
  }
})
