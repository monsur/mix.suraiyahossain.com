# Testing Guide & Plan for mix.suraiyahossain.com

## Overview

This document describes how the Suraiya's Mixtape music player (React + TypeScript, built with Vite) is tested: what exists, how it's organized, the conventions to follow, and what is still not covered.

## Status

| Layer | Tooling | Where | Size |
|-------|---------|-------|------|
| Unit / integration | Vitest + React Testing Library + jsdom | `src/**/*.test.ts(x)` | ~210 tests in 17 files, ~99% statement coverage |
| End-to-end | Playwright (Chromium, Firefox, WebKit, Pixel 5, iPhone 12) | `e2e/*.spec.ts` | 160 test executions per run |
| Production-build checks | Playwright `production` project | `e2e/production.spec.ts` | 5 tests |
| Static checks | TypeScript (`tsc`), ESLint | `npx tsc --noEmit`, `npm run lint` | must be clean |
| CI | none | | all checks run locally |

Run everything before deploying:

```bash
npx tsc --noEmit && npm run lint && npm run test:run && npm run test:e2e
```

For E2E specifics see [e2e-testing.md](e2e-testing.md).

## Testing Frameworks & Tools

- **Vitest** - unit test runner built for Vite projects (native ESM, Jest-compatible API)
- **React Testing Library** - tests components the way users use them
- **@testing-library/jest-dom** - DOM matchers (`toBeInTheDocument`, ...). Imported from `@testing-library/jest-dom/vitest`.
- **@testing-library/user-event** - simulating user interaction
- **jsdom** - DOM environment in Node
- **@vitest/coverage-v8** and **@vitest/ui** - coverage reports and a visual runner
- **Playwright** - E2E in real browsers, with network interception to stub audio

## What Is Tested

### Unit & integration (`src/`)

| File | Covers |
|------|--------|
| `UrlHelper.test.ts` | URL generation for data, art, tracks, S3 and download links, TEST_AUDIO mode |
| `Loader.test.ts` | `loadYear` / `loadAll` happy paths, caching, data transformation, shuffle |
| `Loader.errors.test.ts` | 404, network and bad-JSON failures; error `cause`; Sentry/Logger context; failed loads not cached; `loadAll` failing when one year fails |
| `Logger.test.ts` | Message formatting, Google Analytics calls, Sentry breadcrumbs, no crash when `gtag` is missing |
| `Player.test.tsx` | Controls, play/pause, next/prev, track changes, unmount |
| `Player.audio.test.tsx` | `ended` auto-advance and wrap-around, error reporting to Sentry, `play()` rejection reporting (no unhandled rejection; `AbortError` ignored) |
| `Player.sync.test.tsx` | Play/pause UI staying in sync with the audio element (external pause/resume, rejected play, stale events), no pausing on re-render, synchronous next-track start inside `ended`, no double-loading |
| `Root.test.tsx` | Composition, track position handling, titles, colors |
| `Root.preload.test.tsx` | Next-track preload timer (delay, cancel on change, last track, disabled flag, unmount) using fake timers |
| `AlbumArt*.test.tsx` | Large/small switching on width, resize handling (including a resize before the listener attaches, and cleanup), flip on click |
| `Navigation`, `TrackInfo`, `Links`, `App` tests | Rendering, links, routing helpers |
| `ErrorFallback.test.tsx` | Fallback screen, reset button, route error element reporting to Sentry |

### End-to-end (`e2e/`)

See [e2e-testing.md](e2e-testing.md). In short: page structure, navigation, responsive layout, routing; playback behavior with real audio (auto-advance, wrap-around, staying in sync with the audio element); failure handling (audio, missing and malformed data); and production-build checks (CSP, fonts, Sentry).

## Conventions

- **Test behavior, not implementation.** Assert what a user (or the audio element) would see.
- **Mock at the boundaries.** `Sentry`, `Logger`, `fetch`, `Audio` and SVG imports are mocked; components under test are real. Mock `./Logger` with both `log` and `error` if the code under test calls `Logger.error`.
- **Audio mocks must model state.** Fake `<audio>` elements track `paused`, `ended` and `src` (see `createAudio()` in `Player.sync.test.tsx`), because several bugs lived in how `paused` and the media events relate. Handlers are attached as `onended`, `onerror`, `onplay` and `onpause` properties, so tests call `audio.onended?.()` directly.
- **Test timing-sensitive behavior without `act()` where the point is "synchronous".** For example, "the next track starts inside the `ended` event" asserts immediately after `audio.onended()`, before any re-render.
- **Fake timers for timers.** Use `vi.useFakeTimers()` and wrap advances in `act()`.
- **Check that new tests can fail.** Break the code temporarily (or run the test against the old version) and confirm it goes red. Several tests here were validated that way.
- **Keep tests independent** and reset module-level mutable state such as `Globals` flags and `global.Audio`.
- **Tests don't hardcode the latest year.** Mock data uses fixed values, and code under test reads `Globals`, so bumping `MAX_YEAR` shouldn't require test changes.

## Configuration

- **`vitest.config.mts`** - React and SVGR plugins, `jsdom` environment, `globals: true`, setup file `src/test/setup.ts`, V8 coverage, `e2e/` excluded.
- **`src/test/setup.ts`** - loads jest-dom matchers, unmounts after each test, and installs default `Audio` and `fetch` mocks. Individual tests override `global.Audio` when they need to control it.
- **`src/test/mocks/`** - shared mock track data and an Audio mock helper.
- **`tsconfig.json`** declares `types: ["node", "vite/client", "gtag.js", "vitest/globals"]`. TypeScript 6 no longer loads every `@types/*` package automatically, so add new ambient types there.
- **`playwright.config.ts`** - projects, web servers and reporters; see [e2e-testing.md](e2e-testing.md).

## Commands

```bash
npm test                 # Vitest in watch mode
npm run test:run         # all unit tests once
npm run test:coverage    # coverage report (coverage/)
npm run test:ui          # Vitest UI
npm run test:e2e         # all E2E tests (needs `npx playwright install` once)
npm run test:e2e:prod    # only the production-build checks
npm run lint
npx tsc --noEmit
```

## Known Gaps / Backlog

- **Data validation tests**: no automated check that every `public/years/*/data.json` has the required fields (`year`, `mixTitle`, `backgroundColor`, `textColor`, `spotify`, `tracks[].title/artist/src`), valid colors and URLs, and that `front.jpg`/`back.jpg` exist. Worth adding, because a typo in next year's data only shows up at runtime. Also check that `Globals.MIN_YEAR`/`MAX_YEAR` match the folders in `public/years`.
- **New-mix scripts**: only the filename and matching rules (`scripts/names.mjs`) are tested. Resizing, tagging, zipping and `verify` are checked by running `npm run mix` (see [new-mix-scripts.md](new-mix-scripts.md)).
- **Real-device audio**: no automated check of background/locked-screen auto-advance on iOS or Android. Test by hand after changing `Player.tsx`.
- **Accessibility**: only basic checks (image alt text). No keyboard-navigation, focus or contrast tests.
- **Visual regression**: none.
- **CI**: none. See the GitHub Actions example in [e2e-testing.md](e2e-testing.md) if you want one.
- **Known minor races** not yet fixed or tested: a track skipped if Next is clicked in the instant a track ends, duplicate in-flight loads of the same year in `Loader`, and no fetch timeout.

## Maintenance

- Run the full check before every deploy, and after every dependency update. The annual update steps are in the README.
- When the UI changes, update selectors in `e2e/` (they use component class names such as `.Player`, `.TrackInfoTitle`).
- When a bug is found, write the failing test first, then fix it.
- When adding a year, no test changes should be needed; run the suite to confirm.
- When adding a third-party host (fonts, analytics, CDN), update the CSP in `vite.config.mts`; `npm run test:e2e:prod` catches anything still blocked.

## Resources

- [Vitest Documentation](https://vitest.dev/)
- [React Testing Library](https://testing-library.com/react)
- [Common mistakes with React Testing Library](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
- [Playwright Documentation](https://playwright.dev/)
