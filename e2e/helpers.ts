import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

const TEST_TRACK = fs.readFileSync(
  path.resolve(process.cwd(), 'public/testtrack.mp3')
)

/**
 * Serve a tiny local mp3 instead of hitting S3, so tests are fast, offline-safe
 * and deterministic.
 */
export async function stubAudio(page: Page) {
  await page.route('https://s3.amazonaws.com/**/*.mp3', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      body: TEST_TRACK,
    })
  )
}

/** Make audio requests fail, as if S3 were down or a track file were missing. */
export async function failAudio(page: Page) {
  await page.route('https://s3.amazonaws.com/**/*.mp3', (route) =>
    route.fulfill({ status: 404, body: 'not found' })
  )
}

/** Keep tests hermetic: don't send analytics hits to Google. */
export async function stubAnalytics(page: Page) {
  await page.route(/google-analytics\.com|googletagmanager\.com|analytics\.google\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  )
}

/**
 * Record every `new Audio()` the app creates on `window.__audios`, so tests can
 * fire media events ("ended", "error") without waiting for real playback.
 */
export async function trackAudioElements(page: Page) {
  await page.addInitScript(() => {
    const w = window as any
    const OriginalAudio = w.Audio
    w.__audios = []
    w.Audio = function (...args: unknown[]) {
      const audio = new OriginalAudio(...args)
      w.__audios.push(audio)
      return audio
    }
    w.Audio.prototype = OriginalAudio.prototype
  })
}

/**
 * Fire a media event on the Player's audio element (the one with an `onended`
 * handler attached; the other is the silent next-track preloader).
 */
export async function fireOnPlayerAudio(page: Page, type: 'ended' | 'error') {
  await page.evaluate((eventType) => {
    const audios: HTMLAudioElement[] = (window as any).__audios
    const player = audios.find((a) => a.onended)
    if (!player) throw new Error('Player audio element not found')
    player.dispatchEvent(new Event(eventType))
  }, type)
}
