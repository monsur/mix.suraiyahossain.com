# End-to-End (E2E) Testing Guide

This document provides comprehensive information about the E2E testing setup for the music player application using Playwright.

## Overview

End-to-End tests verify the complete user experience by running tests in real browsers against the actual application. Unlike unit and integration tests that use mocks, E2E tests interact with the real application as a user would.

## What E2E Tests Cover

E2E tests in this project verify:

1. **Full User Workflows**
   - Playing and pausing music
   - Navigating between tracks
   - Switching between years
   - Interacting with album art

2. **Cross-Browser Compatibility**
   - Chromium (Chrome, Edge)
   - Firefox
   - WebKit (Safari)

3. **Responsive Design**
   - Desktop viewports
   - Mobile viewports (Pixel 5, iPhone 12)
   - Touch interactions on mobile

4. **Real-World Scenarios**
   - Actual network requests to data.json files
   - Real DOM interactions
   - Actual routing behavior
   - Performance metrics

## Test Structure

```
e2e/
├── helpers.ts              # Shared helpers (audio stubbing, media-event helpers)
├── music-player.spec.ts    # Page structure, navigation, layout, routing, basic perf/a11y
├── playback.spec.ts        # Auto-advance, wrap-around, audio/data failure handling
├── player-sync.spec.ts     # Play/pause UI staying in sync with real audio (plays real audio)
└── production.spec.ts      # Production build only: CSP, fonts, Sentry (see below)
```

`music-player`, `playback` and `player-sync` run against the **dev server** in all five browser
projects. `production.spec.ts` runs only in the `production` project (Chromium) against a fresh
`vite build` served by `vite preview`, because the Content-Security-Policy only exists in the build.

## Running E2E Tests

### Prerequisites

Install the Playwright browsers once per machine (Chromium, Firefox and WebKit are all used):

```bash
npx playwright install
```

If a whole browser's tests fail with "Executable doesn't exist ... run `npx playwright install`",
that browser simply isn't installed.

Stop any `npm run dev` or `npm run preview` you have running first. `npm run test:e2e` starts its own
servers on ports **5173** (dev) and **4173** (production preview). It reuses a dev server that's already
on 5173, but it never reuses 4173, so the production checks can't run against a stale build.

### Basic Commands

#### Run all E2E tests (headless)
```bash
npm run test:e2e
```

This runs every project in headless mode: the five browser projects plus the production-build checks
(about 160 tests, roughly 30 seconds).

#### Run only the production-build checks
```bash
npm run test:e2e:prod
```

This builds the app, serves it with `vite preview`, and verifies the CSP, self-hosted fonts and Sentry
reporting.

#### Run with visible browser (headed mode)
```bash
npm run test:e2e:headed
```

Useful for watching tests execute in real-time.

#### Interactive UI Mode
```bash
npm run test:e2e:ui
```

Opens Playwright's interactive UI for:
- Running individual tests
- Watching test execution
- Debugging failures
- Viewing screenshots and traces

#### Debug Mode
```bash
npm run test:e2e:debug
```

Opens tests in debug mode with Playwright Inspector for step-by-step debugging.

#### View Test Report
```bash
npm run test:e2e:report
```

Opens the HTML test report from the last run. The report is written to `playwright-report/` after every
run, but it never opens (or blocks the terminal) on its own. It shows:
- Test results
- Screenshots of failures
- Execution traces

### Running Specific Tests

#### Run a specific test file
```bash
npx playwright test e2e/music-player.spec.ts
npx playwright test player-sync --project=chromium
```

#### Run a specific browser
```bash
npx playwright test --project=chromium
npx playwright test --project=firefox
npx playwright test --project=webkit
```

#### Run mobile tests only
```bash
npx playwright test --project="Mobile Chrome"
npx playwright test --project="Mobile Safari"
```

#### Hunt for flaky tests
```bash
npx playwright test playback player-sync --repeat-each=10 --workers=8
```
Run it while the machine is busy; timing races show up under load.

#### Run a specific test by name
```bash
npx playwright test -g "should load the homepage"
```

## Test Configuration

Configuration is in `playwright.config.ts`:

### Key Settings

- **testDir**: `./e2e` - Location of test files
- **baseURL**: `http://localhost:5173` (dev server); the `production` project uses `http://localhost:4173`
- **retries**: 2 on CI, 0 locally
- **workers**: 1 on CI (serial), parallel locally
- **reporter**: console list plus an HTML report that never auto-opens
- **timeout**: Default 30 seconds per test
- **webServer**: starts the dev server (reused if running) and a freshly built `vite preview` (never reused)

### Projects

1. **Desktop** (dev server)
   - `chromium` (Chrome, Edge, Brave)
   - `firefox`
   - `webkit` (Safari)

2. **Mobile** (dev server)
   - `Mobile Chrome` (Pixel 5)
   - `Mobile Safari` (iPhone 12)

3. **`production`** (production build, Chromium only; runs only `production.spec.ts`)

## Writing E2E Tests

### Best Practices

1. **Use Stable Selectors**
   ```typescript
   // This app has no data-testid attributes; its component class names are the stable hooks
   page.locator('.Player')            page.locator('.TrackInfo .TrackInfoTitle')
   page.locator('.Navigation a')      page.locator('.Player .playPause')

   // Prefer roles and text where possible
   page.getByRole('button', { name: 'Try Again' })

   // Avoid: positional or incidental selectors (the prev/next buttons are
   // currently found by index: svg.nth(0) / svg.nth(2))
   ```

2. **Wait for Elements**
   ```typescript
   // Wait for visibility
   await page.locator('.Player').waitFor({ state: 'visible' })

   // Use auto-waiting assertions
   await expect(page.locator('.Player')).toBeVisible()
   ```

3. **Handle Async Operations**
   ```typescript
   // Wait for network or navigation
   await page.waitForTimeout(500) // Use sparingly

   // Better: Wait for specific state
   await expect(page.locator('.track-title')).toContainText('New Track')
   ```

4. **Clean Up State**
   ```typescript
   test.beforeEach(async ({ page }) => {
     // Start from home page for each test
     await page.goto('/')
   })
   ```

### Techniques used in this repo

These helpers live in `e2e/helpers.ts`:

- **`stubAudio(page)`** serves `public/testtrack.mp3` for any S3 `.mp3` request, so tests play real audio
  quickly and offline. **`failAudio(page)`** returns 404s instead. **`stubAnalytics(page)`** keeps Google
  Analytics from calling out.
- **`trackAudioElements(page)`** records every `new Audio()` the app creates on `window.__audios`
  (the Player's element is the one with an `onended` handler; the other is the silent preloader).
  Tests use it to read real playback state (`paused`, `currentTime`) or to fire media events.
- **`fireOnPlayerAudio(page, 'ended' | 'error')`** dispatches a media event without waiting for real
  playback. Check anything that must happen *synchronously* inside the event in the same
  `page.evaluate`, before React re-renders.
- **`waitUntilPlaying(page)`** resolves once audio is genuinely advancing. If a headless browser can't
  decode the test mp3, the player-sync tests skip rather than fail.
- **`logSrcAssignments(page)`** records every `audio.src` assignment (reassigning the same `src`
  restarts the load), so tests can assert a track isn't loaded twice.
- To tell the play icon from the pause icon, compare the `.playPause` element's `innerHTML` before and after.

Avoid fixed sleeps. Prefer `expect(...)` and `expect.poll(...)`, which retry. Several bugs here were
timing races that only showed up under load, so check new tests with `--repeat-each` while the machine
is busy.

### Example Test

```typescript
test('should play music and advance to next track', async ({ page }) => {
  await page.goto('/')

  // Verify initial state
  await expect(page.locator('.Player')).toBeVisible()

  // Click play button
  const playButton = page.locator('.playPause').first()
  await playButton.click()

  // Verify playing state (pause button now visible)
  await expect(page.locator('.playPause')).toBeVisible()

  // Click next track
  const nextButton = page.locator('.Player svg').nth(2)
  await nextButton.click()

  // Verify track changed
  await page.waitForTimeout(500)
  const trackTitle = page.locator('.TrackInfo .title')
  const newTitle = await trackTitle.textContent()
  expect(newTitle).toBeTruthy()
})
```

## Debugging Failed Tests

### 1. Run in Headed Mode
```bash
npm run test:e2e:headed
```

Watch the browser to see what's happening.

### 2. Use Debug Mode
```bash
npm run test:e2e:debug
```

Step through tests line by line with Playwright Inspector.

### 3. Check Screenshots
Failed tests automatically capture screenshots saved to:
```
test-results/
  └── [test-name]/
      └── test-failed-1.png
```

### 4. View Traces
Enable traces in config to record:
- Network requests
- Console logs
- DOM snapshots
- Screenshots at each step

View traces with:
```bash
npx playwright show-trace test-results/.../trace.zip
```

### 5. Console Logs
Add debug output in tests:
```typescript
console.log('Current URL:', page.url())
console.log('Element text:', await element.textContent())
```

## CI/CD Integration

There is no CI workflow in this repository at the moment; all tests are run locally. If you add one,
this is a starting point:

### GitHub Actions Example

```yaml
name: E2E Tests
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24

      - name: Install dependencies
        run: npm ci

      - name: Install Playwright Browsers
        run: npx playwright install --with-deps

      - name: Run E2E tests
        run: npm run test:e2e

      - name: Upload test results
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: playwright-report
          path: playwright-report/
```

## Performance Considerations

E2E tests are slower than unit/integration tests:

- **Unit tests**: ~100ms per test
- **Integration tests**: ~200-500ms per test
- **E2E tests**: ~2-10 seconds per test

### Optimization Tips

1. **Run in Parallel**
   - Playwright runs tests in parallel by default
   - Reduce `workers` if tests are flaky

2. **Use Selective Testing**
   - Run E2E tests only for critical paths
   - Keep comprehensive unit/integration tests

3. **Share Browser Contexts**
   - Tests in same file can share browser contexts
   - Use `test.describe.configure({ mode: 'serial' })` for dependent tests

4. **Skip Heavy Tests in Development**
   ```typescript
   test.skip(process.env.NODE_ENV === 'development', 'Skip in dev mode')
   ```

## Comparison: E2E vs Integration Tests

| Aspect | E2E Tests | Integration Tests |
|--------|-----------|-------------------|
| **Browser** | Real (Chromium, Firefox, WebKit) | jsdom (simulated) |
| **Speed** | Slow (seconds) | Fast (milliseconds) |
| **Network** | Real HTTP requests | Mocked |
| **Audio** | Real Audio API | Mocked |
| **Confidence** | Highest | Medium |
| **Cost** | High (CI minutes) | Low |
| **Debugging** | Harder | Easier |
| **When to Use** | Critical user paths | Most features |

## When to Use E2E Tests

✅ **Use E2E tests for:**
- Critical user workflows (play music, navigate)
- Cross-browser compatibility issues
- Mobile/responsive behavior
- Real network interactions
- Performance testing
- Visual regression testing

❌ **Don't use E2E tests for:**
- Testing every edge case (use unit tests)
- Testing error states (use integration tests)
- Testing internal logic (use unit tests)
- Rapid development iteration

## Maintenance

### Keeping Tests Stable

1. **Use stable selectors** (component class names, roles, visible text)
2. **Avoid timing dependencies** (use waitFor instead of sleep)
3. **Keep tests independent** (each test can run alone)
4. **Update regularly** with UI changes
5. **Review flaky tests** and improve or remove them

### Updating Tests

When the UI changes:

1. Run tests to identify failures
2. Update selectors if structure changed
3. Update assertions if behavior changed
4. Verify tests pass in all browsers
5. Check mobile viewports still work

## Resources

- [Playwright Documentation](https://playwright.dev/)
- [Best Practices](https://playwright.dev/docs/best-practices)
- [CI/CD Guide](https://playwright.dev/docs/ci)
- [Trace Viewer](https://playwright.dev/docs/trace-viewer)
- [Debugging Guide](https://playwright.dev/docs/debug)

## Test Coverage

Current E2E coverage:

- ✅ Homepage loading and component visibility
- ✅ Album art display, desktop vs mobile layouts, flip on mobile
- ✅ Track navigation (prev/next) and year navigation
- ✅ Hash-based routing
- ✅ Auto-advance when a track ends (synthetic event and a track genuinely finishing)
- ✅ Wrap-around and stop after the last track
- ✅ Play/pause icon staying in sync when audio is paused/resumed from outside the UI
- ✅ Playback continuing across re-renders (clicking the current year link) and track skips
- ✅ Audio load failure, missing year data, and malformed data, with "Try Again" recovery
- ✅ Production build: strict CSP, no CSP violations during playback, self-hosted fonts, inline-script allow-list
- ✅ Production build: uncaught errors reach Sentry (skipped when no `VITE_SENTRY_DSN` is configured)
- ✅ Page performance and basic accessibility
- ✅ Error-free console

**Total E2E tests**: 31 specs run in each of 5 browser projects (155) plus 5 production-build checks = **160 test executions per run**
