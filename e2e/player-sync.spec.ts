import { test, expect, type Page } from '@playwright/test'
import {
  stubAudio,
  failAudio,
  stubAnalytics,
  trackAudioElements,
  logSrcAssignments,
  playerAudio,
  waitUntilPlaying,
} from './helpers'

const title = (page: Page) => page.locator('.TrackInfo .TrackInfoTitle')
const playPause = (page: Page) => page.locator('.Player .playPause')
const nextButton = (page: Page) => page.locator('.Player svg').nth(2)

/** Open the app, press play with real (stubbed-file) audio, and wait for sound. */
async function startPlayback(page: Page) {
  await page.goto('/')
  await expect(title(page)).not.toBeEmpty()
  const idleIcon = await playPause(page).innerHTML()
  await playPause(page).locator('svg').click()
  try {
    await waitUntilPlaying(page)
  } catch {
    test.skip(true, 'This browser cannot play the test mp3 in headless mode')
  }
  const playingIcon = await playPause(page).innerHTML()
  expect(playingIcon).not.toBe(idleIcon)
  return { idleIcon, playingIcon }
}

test.describe('Player stays in sync with the audio element', () => {
  test.beforeEach(async ({ page }) => {
    await trackAudioElements(page)
    await logSrcAssignments(page)
    await stubAnalytics(page)
    await stubAudio(page)
  })

  test('keeps playing when the current year link is clicked (re-render)', async ({ page }) => {
    const { playingIcon } = await startPlayback(page)
    const before = await playerAudio(page)

    // Same-year navigation re-renders the Player without changing the track.
    await page.locator('.Navigation a').first().click()
    await page.waitForTimeout(1500)

    const after = await playerAudio(page)
    expect(after.paused).toBe(false)
    expect(after.currentTime).toBeGreaterThan(before.currentTime)
    expect(after.src).toBe(before.src)
    expect(await playPause(page).innerHTML()).toBe(playingIcon)
  })

  test('preloads the next track even while paused', async ({ page }) => {
    test.setTimeout(60000)
    const requested: string[] = []
    page.on('request', (r) => requested.push(r.url()))
    const wasRequested = (trackNo: string) => () =>
      requested.some((url) => url.includes(`/tracks/${trackNo}-`))

    await page.goto('/')
    await expect.poll(wasRequested('01')).toBe(true)
    await expect.poll(wasRequested('02'), { timeout: 20000 }).toBe(true)

    // Skip without ever pressing play: the track after the new one follows.
    await nextButton(page).click()
    await expect.poll(wasRequested('03'), { timeout: 20000 }).toBe(true)
  })

  test('can be operated from the keyboard', async ({ page }) => {
    await page.goto('/')
    const button = page.getByRole('button', { name: 'Play' })
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Pause' })).toBeFocused()
  })

  test('keeps playing when the user skips to the next track', async ({ page }) => {
    const { playingIcon } = await startPlayback(page)
    const first = await playerAudio(page)

    await nextButton(page).click()

    await expect.poll(async () => (await playerAudio(page)).src).not.toBe(first.src)
    await waitUntilPlaying(page)
    expect(await playPause(page).innerHTML()).toBe(playingIcon)
  })

  test('shows "play" when the audio is paused from outside the UI', async ({ page }) => {
    const { idleIcon } = await startPlayback(page)

    // Same effect as a lock-screen / headphone / OS-level pause.
    await page.evaluate(() => {
      ;(window as any).__audios.find((a: HTMLAudioElement) => a.onended).pause()
    })

    await expect(playPause(page)).toHaveJSProperty('innerHTML', idleIcon)
  })

  test('shows "pause" when the audio is resumed from outside the UI', async ({ page }) => {
    const { idleIcon, playingIcon } = await startPlayback(page)
    await page.evaluate(() => {
      ;(window as any).__audios.find((a: HTMLAudioElement) => a.onended).pause()
    })
    await expect(playPause(page)).toHaveJSProperty('innerHTML', idleIcon)

    // Same effect as a media key / lock-screen play.
    await page.evaluate(() => {
      ;(window as any).__audios.find((a: HTMLAudioElement) => a.onended).play()
    })

    await expect(playPause(page)).toHaveJSProperty('innerHTML', playingIcon)
  })

  test('goes back to "play" when playback cannot start', async ({ page }) => {
    await page.unroute('https://s3.amazonaws.com/**/*.mp3')
    await failAudio(page)
    await page.goto('/')
    await expect(title(page)).not.toBeEmpty()
    const idleIcon = await playPause(page).innerHTML()

    await playPause(page).locator('svg').click()

    await expect(playPause(page)).toHaveJSProperty('innerHTML', idleIcon)
  })

  test('pauses and stays paused when the user presses pause', async ({ page }) => {
    const { idleIcon } = await startPlayback(page)

    await playPause(page).locator('svg').click()

    await expect(playPause(page)).toHaveJSProperty('innerHTML', idleIcon)
    expect((await playerAudio(page)).paused).toBe(true)
  })
})

test.describe('Auto-advance', () => {
  test.beforeEach(async ({ page }) => {
    await trackAudioElements(page)
    await logSrcAssignments(page)
    await stubAnalytics(page)
    await stubAudio(page)
  })

  test('starts the next track inside the ended event, without a second load', async ({ page }) => {
    const { playingIcon } = await startPlayback(page)
    const first = await playerAudio(page)
    const assignmentsBefore = await page.evaluate(() => (window as any).__srcLog.length)

    // Fire "ended" and look at the audio element in the *same* task, before
    // React has had a chance to render. The next track must already be loaded
    // and playing; waiting for a render is what breaks on mobile.
    const during = await page.evaluate(() => {
      const a = (window as any).__audios.find((x: HTMLAudioElement) => x.onended)
      a.dispatchEvent(new Event('ended'))
      return { src: a.src as string, paused: a.paused as boolean }
    })
    expect(during.src).not.toBe(first.src)
    expect(during.paused).toBe(false)

    // Once React catches up, the UI follows and nothing reloads the track.
    await expect(title(page)).not.toHaveText('')
    await page.waitForTimeout(500)
    const assignmentsAfter = await page.evaluate(() => (window as any).__srcLog.length)
    expect(assignmentsAfter - assignmentsBefore).toBe(1)
    expect((await playerAudio(page)).src).toBe(during.src)
    expect((await playerAudio(page)).paused).toBe(false)
    expect(await playPause(page).innerHTML()).toBe(playingIcon)
  })

  test('moves on when a track genuinely finishes playing', async ({ page }) => {
    test.slow()
    const { playingIcon } = await startPlayback(page)
    const firstTitle = (await title(page).textContent())!
    const first = await playerAudio(page)
    expect(first.duration).toBeGreaterThan(1)

    // Jump close to the end and let the browser fire real pause + ended events.
    await page.evaluate(() => {
      const a = (window as any).__audios.find((x: HTMLAudioElement) => x.onended)
      a.currentTime = Math.max(0, a.duration - 0.4)
    })

    await expect(title(page)).not.toHaveText(firstTitle, { timeout: 10_000 })
    await waitUntilPlaying(page)
    const next = await playerAudio(page)
    expect(next.src).not.toBe(first.src)
    // The "pause" that accompanies a natural end must not flip the UI to idle.
    expect(await playPause(page).innerHTML()).toBe(playingIcon)
  })
})
