import { test, expect, type Page } from '@playwright/test'
import {
  stubAudio,
  failAudio,
  stubAnalytics,
  trackAudioElements,
  fireOnPlayerAudio,
} from './helpers'

const title = (page: Page) => page.locator('.TrackInfo .TrackInfoTitle')
const details = (page: Page) => page.locator('.TrackInfo .TrackInfoDetails')
const playPause = (page: Page) => page.locator('.Player .playPause')
const nextButton = (page: Page) => page.locator('.Player svg').nth(2)

/** Click "next" until the last track is showing (it has no "Next:" line). */
async function goToLastTrack(page: Page) {
  for (let i = 0; i < 200; i++) {
    if (((await details(page).textContent()) ?? '').trim() === '') return
    await nextButton(page).click()
  }
  throw new Error('Never reached the last track')
}

test.describe('Playback', () => {
  test.beforeEach(async ({ page }) => {
    await trackAudioElements(page)
    await stubAnalytics(page)
    await stubAudio(page)
    await page.goto('/')
    await expect(title(page)).not.toBeEmpty()
  })

  test('advances to the next track when the current one ends', async ({ page }) => {
    const firstTitle = (await title(page).textContent())!
    // "Next: <title> - <artist>" tells us which track should come up.
    const upNext = ((await details(page).textContent()) ?? '')
      .replace(/^Next:\s*/, '')
      .split(' - ')[0]
    expect(upNext).not.toBe('')

    await playPause(page).locator('svg').click()
    await fireOnPlayerAudio(page, 'ended')

    await expect(title(page)).not.toHaveText(firstTitle)
    await expect(title(page)).toHaveText(upNext)
  })

  test('keeps playing state when auto-advancing mid-playlist', async ({ page }) => {
    const idleIcon = await playPause(page).innerHTML()
    await playPause(page).locator('svg').click()
    const playingIcon = await playPause(page).innerHTML()
    expect(playingIcon).not.toBe(idleIcon)

    await fireOnPlayerAudio(page, 'ended')

    // Still showing the "playing" (pause) icon on the new track.
    await expect(playPause(page)).toHaveJSProperty('innerHTML', playingIcon)
  })

  test('wraps to the first track and stops after the last track ends', async ({ page }) => {
    const firstTitle = (await title(page).textContent())!
    const idleIcon = await playPause(page).innerHTML()

    await goToLastTrack(page)
    await expect(title(page)).not.toHaveText(firstTitle)
    await playPause(page).locator('svg').click()
    await fireOnPlayerAudio(page, 'ended')

    await expect(title(page)).toHaveText(firstTitle)
    // Playback stopped, so the play icon is back.
    await expect(playPause(page)).toHaveJSProperty('innerHTML', idleIcon)
  })
})

test.describe('Failure handling', () => {
  test('stays usable when a track fails to load', async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (e) => pageErrors.push(e.message))
    await trackAudioElements(page)
    await stubAnalytics(page)
    await failAudio(page)
    await page.goto('/')
    await expect(title(page)).not.toBeEmpty()
    const firstTitle = (await title(page).textContent())!

    await playPause(page).locator('svg').click()
    await fireOnPlayerAudio(page, 'error')

    // The UI is still rendered and the user can move on to another track.
    await expect(page.locator('.Player')).toBeVisible()
    await nextButton(page).click()
    await expect(title(page)).not.toHaveText(firstTitle)
    expect(pageErrors).toEqual([])
  })

  test('shows the error screen when year data is missing, and recovers on retry', async ({ page }) => {
    await stubAnalytics(page)
    await page.route('**/years/*/data.json', (route) =>
      route.fulfill({ status: 404, body: 'not found' })
    )
    await page.goto('/')

    await expect(page.getByText('Oops! Something went wrong')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try Again' })).toBeVisible()
    await expect(page.locator('.Player')).toHaveCount(0)

    // Once the data is reachable again, "Try Again" reloads into a working app.
    await page.unroute('**/years/*/data.json')
    await page.getByRole('button', { name: 'Try Again' }).click()

    await expect(page.locator('.Player')).toBeVisible()
    await expect(title(page)).not.toBeEmpty()
  })

  test('shows the error screen when the data file is malformed', async ({ page }) => {
    await stubAnalytics(page)
    await page.route('**/years/*/data.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{not json' })
    )
    await page.goto('/')

    await expect(page.getByText('Oops! Something went wrong')).toBeVisible()
  })
})
