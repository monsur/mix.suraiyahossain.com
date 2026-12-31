import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { stubAudio, trackAudioElements, fireOnPlayerAudio } from './helpers'

/**
 * These run against the production build (`vite build` + `vite preview`), which is
 * the only place the Content-Security-Policy exists. See the "production" project
 * in playwright.config.ts.
 */

function hasSentryDsn(): boolean {
  if (process.env.VITE_SENTRY_DSN) return true
  try {
    return /^VITE_SENTRY_DSN=\S+/m.test(fs.readFileSync('.env', 'utf8'))
  } catch {
    return false
  }
}

test.describe('Production build', () => {
  test('ships a strict Content-Security-Policy', async ({ page }) => {
    await page.goto('/')
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content')

    expect(csp).toBeTruthy()
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("object-src 'none'")
    const scriptSrc = csp!.split(';').find((d) => d.trim().startsWith('script-src'))!
    expect(scriptSrc).not.toContain("'unsafe-inline'")
    expect(scriptSrc).not.toContain("'unsafe-eval'")
  })

  test('the app runs with no CSP violations or page errors', async ({ page }) => {
    const violations: string[] = []
    const pageErrors: string[] = []
    page.on('pageerror', (e) => pageErrors.push(e.message))
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text())
    })
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        console.error(`Content Security Policy: ${e.violatedDirective} blocked ${e.blockedURI}`)
      })
    })
    await trackAudioElements(page)
    await stubAudio(page) // CSP is evaluated before the route handler, so media-src is still exercised

    await page.goto('/')
    await expect(page.locator('.Player')).toBeVisible()
    await page.locator('.Player .playPause svg').click()
    await page.locator('.Player svg').nth(2).click() // next
    await fireOnPlayerAudio(page, 'ended')
    await page.locator('.Navigation a').first().click() // another year
    await page.waitForLoadState('networkidle')
    await page.evaluate(() => document.fonts.ready)

    expect(violations).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test('self-hosts its fonts (no Google Fonts requests)', async ({ page }) => {
    const external: string[] = []
    page.on('request', (r) => {
      if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) external.push(r.url())
    })

    await page.goto('/')
    await expect(page.locator('.Footer')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)

    expect(external).toEqual([])
    const loadedFamilies = await page.evaluate(() =>
      [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''))
    )
    expect(loadedFamilies).toContain('Libre Caslon Text')
    expect(loadedFamilies).toContain('Pontano Sans')
  })

  test('has no inline <script> other than the allow-listed analytics bootstrap', async ({ page }) => {
    await page.goto('/')
    const inline = await page.evaluate(() =>
      [...document.querySelectorAll('script:not([src])')].map((s) => s.textContent ?? '')
    )

    expect(inline).toHaveLength(1)
    expect(inline[0]).toContain('gtag')
  })

  test('reports uncaught errors to Sentry', async ({ page }) => {
    test.skip(!hasSentryDsn(), 'No VITE_SENTRY_DSN configured for this build')

    await page.route(/ingest\.(us\.)?sentry\.io/, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    )
    await page.goto('/')
    await expect(page.locator('.Player')).toBeVisible()

    const envelope = page.waitForRequest(
      (r) =>
        r.method() === 'POST' &&
        /ingest\.(us\.)?sentry\.io/.test(r.url()) &&
        (r.postData() ?? '').includes('e2e sentry check'),
      { timeout: 15_000 }
    )
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('e2e sentry check')
      }, 0)
    })

    expect((await envelope).url()).toContain('/envelope/')
  })
})
