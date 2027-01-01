# mix.suraiyahossain.com

A React + TypeScript music player for our annual mixtape collection. Built with [Vite](https://vitejs.dev/).

The biggest development since this README was first written: AI. If you get stuck, ask Claude for help.

## First Time Setup

1. **Install Node.js** (recommended: use nvm)
   ```bash
   # Automatically uses the version specified in .nvmrc
   nvm install
   nvm use

   # Update npm to latest
   npm install -g npm@latest
   ```

   > **Note:** `.nvmrc` and `.node-version` pin a Node.js 24 LTS release. Most version managers (nvm, fnm, asdf) pick it up automatically. Stay on an even-numbered (LTS) release; odd-numbered releases such as 25 never become LTS.

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Install the Playwright browsers** (needed once per machine, for the E2E tests)
   ```bash
   npx playwright install
   ```

4. **Start development server**
   ```bash
   npm run dev
   ```

5. **Configure error tracking**
   This project uses [Sentry](https://sentry.io) for error tracking and monitoring. See [docs/SENTRY_SETUP.md](docs/SENTRY_SETUP.md) for complete setup instructions.


## Annual Update Process

Do this once a year, before adding the new mix. Work on a branch.

```bash
# 1. Update Node.js to the latest LTS (even-numbered) release
nvm ls-remote --lts
nvm install --lts
nvm use --lts
npm install -g npm@latest

# 2. Update .nvmrc and .node-version files
node --version > .nvmrc
node --version > .node-version

# 3. See what's outdated and what has known vulnerabilities
npm outdated
npm audit

# 4. Update packages
npm update                      # everything within current semver ranges
npm audit fix                   # non-breaking security fixes
npm install <pkg>@latest ...    # major upgrades, a few at a time (see notes below)

# 5. Check everything
npx tsc --noEmit
npm run lint
npm run test:run
npm run test:e2e                # all browsers + the production-build checks
npm run build && npm run preview   # click around by hand, check the console
```

Notes from past updates:

- **Upgrade majors in small groups** and run the checks between them. Vite and `@vitejs/plugin-react` move together, as do `vitest` and its `@vitest/*` packages.
- **TypeScript is limited by `typescript-eslint`.** Check its `typescript` peer range before upgrading TypeScript (TypeScript 7 was blocked on this at the end of 2026). Don't force it with `--legacy-peer-deps`; that leaves a broken dependency tree.
- **`npm audit` reports moderate `glob` warnings under `@sentry/vite-plugin`.** It is a build-only tool. Don't force a newer `glob` with `overrides`: glob 15 breaks the plugin's source map upload, and only a real deploy shows it. Re-check after each plugin release.
- **`npm outdated` misses renamed packages.** React Router 8 ships only as `react-router`; the old `react-router-dom` stayed on 7.x and looked current.
- **Source map upload only runs on `npm run deploy`.** After upgrading the Sentry plugin, check that the next deploy shows source maps in Sentry.
- **`npm audit fix --force` is rarely the answer.** Read what it would change first.
- **After changing dependencies, re-test the production build**, not just dev. The Content-Security-Policy only exists in the build (see [Security](#security)).

## Adding a new year

Update Node and dependencies first (see above).

### What you provide

Put these in `~/Downloads/{YEAR}/`:

| File | Notes |
|---|---|
| `front.png` / `back.png` | Square, sRGB, 1500px or larger, exported from Photoshop (at least 1200px; maximum-quality `.jpg` also works) |
| `mp3s/` | All the songs, any filenames. Never modified |
| `data.json` | Copy [scripts/data.template.json](scripts/data.template.json) and fill it in. Tracks go in mix order. AI is good at reading them off the back cover |

Needs `ffmpeg` and `mozjpeg` (`brew install ffmpeg mozjpeg`), on a Mac.
Full details and troubleshooting: [docs/new-mix-scripts.md](docs/new-mix-scripts.md).

### Run it

```bash
npm run mix -- {YEAR}
```

This resizes the covers, names and tags the MP3s (it shows which file it matched
to which track and waits for your OK), builds the zip, then pauses while you
upload to the S3 bucket `mix.suraiyahossain.com`:

- `~/Downloads/{YEAR}/output/tracks/` to `{YEAR}/tracks/`
- `~/Downloads/{YEAR}/output/{mixTitle}.zip` to `{YEAR}/`

Finally it checks every file is on S3 and sets `MAX_YEAR` in `src/Globals.ts`.

Single steps can be run with `npm run mix -- {YEAR} art` (or `names`, `tag`,
`zip`, `verify`). Edit only your `data.json` in `~/Downloads/{YEAR}/`: the copy in
`public/years/{YEAR}/` is overwritten by every step.

### Publish

 * Run `npm run lint && npm run test:run && npm run test:e2e`
 * Check it with `npm run build && npm run preview`: play a track, try the download link, look for errors in the browser console
 * Commit `public/years/{YEAR}/` and `src/Globals.ts`
 * Deploy (see [Build & Deploy](#build--deploy))
 * Snapshot the deployed site to an archive branch named after the year, e.g. `git push origin HEAD:refs/heads/2026`

## Available Scripts

#### `npm run mix -- {YEAR}`

Prepares a new mix: art, MP3 names and tags, zip and upload checks. See [docs/new-mix-scripts.md](docs/new-mix-scripts.md).

### Development

#### `npm run dev`

Starts the Vite development server with instant hot module replacement (HMR).

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) to view it in the browser. The page reloads instantly when you make edits.

**Why it's fast:** Vite uses native ES modules in development - no bundling required!

### Code quality

#### `npm run lint`

Runs ESLint (flat config in `eslint.config.mjs`) over the whole project.

#### `npx tsc --noEmit`

Type-checks without building. `npm run build` also runs this first.

### Testing

#### `npm test`

Runs the unit/integration test suite in watch mode. Tests re-run when you make changes.

```bash
npm test
```

This project uses [Vitest](https://vitest.dev/) with React Testing Library.

#### `npm run test:run`

Runs all unit/integration tests once.

```bash
npm run test:run
```

#### `npm run test:coverage`

Generates a code coverage report (terminal summary plus HTML in `coverage/`).

```bash
npm run test:coverage
```

#### `npm run test:ui`

Opens the Vitest UI for interactive test exploration and debugging.

**Unit/integration coverage:** about 210 tests in 17 files, roughly 99% of statements. They cover:
- Utilities (UrlHelper, Loader including its error paths, Logger)
- Every UI component
- The Player's audio behavior: auto-advance, playlist wrap-around, play/pause staying in sync with the audio element, error reporting, and re-render safety
- Root's next-track preloading timer
- Error fallback screens
- Mock implementations of the Audio API, Router, Sentry and fetch

See [docs/testing_plan.md](docs/testing_plan.md) for the testing strategy and conventions.

#### E2E Testing

[Playwright](https://playwright.dev/) tests run the real app in real browsers: Chromium, Firefox, WebKit, and mobile Chrome/Safari emulation. Run `npx playwright install` once first.

##### `npm run test:e2e`

Runs everything (about 160 tests, roughly 30 seconds). It starts its own servers: the dev server on port 5173 and a freshly built production preview on port 4173. Stop any `npm run dev` / `npm run preview` you have running first.

```bash
npm run test:e2e
```

##### `npm run test:e2e:prod`

Runs only the checks against the production build: the Content-Security-Policy, self-hosted fonts, and Sentry reporting.

##### `npm run test:e2e:ui` / `test:e2e:headed` / `test:e2e:debug`

Interactive UI, visible browsers, and step-through debugging.

##### `npm run test:e2e:report`

Opens the HTML report from the last run (screenshots and traces for failures). The report is written to `playwright-report/` after every run but never opens by itself.

```bash
npx playwright test player-sync --project=chromium   # one spec, one browser
```

**E2E coverage:**
- Page structure, album art, navigation, links, responsive layout and routing
- Playback: play/pause, next/prev, auto-advance (both a synthetic `ended` event and a track genuinely finishing), wrap-around at the end of the playlist
- The play/pause button staying in sync with the audio when it is paused or resumed from outside the page
- Failure handling: audio that fails to load, missing or malformed year data, and recovery with "Try Again"
- Production build: CSP present and strict, no CSP violations while playing audio, self-hosted fonts, and uncaught errors reaching Sentry

S3 audio is replaced with a tiny local mp3 in the tests, so they are fast and work offline. See [docs/e2e-testing.md](docs/e2e-testing.md) for details.

### Build & Deploy

#### `npm run build`

Builds the app for production to the `build` folder.

```bash
npm run build
```

The build:
- Runs TypeScript type checking first (`tsc`)
- Bundles with Vite using Rollup
- Optimizes and minifies code
- Outputs to `build/` directory (ready for gh-pages)

#### `npm run preview`

Preview the production build locally before deploying.

```bash
npm run preview
```

This serves the `build` folder so you can test the production build on [http://localhost:4173](http://localhost:4173).

#### `npm run deploy`

Deploys the site to GitHub Pages.

```bash
npm run deploy
```

This runs `npm run build` then pushes the `build` folder to the `gh-pages` branch.

> **Source maps and Sentry:** `npm run deploy` builds with `SENTRY_UPLOAD=1` (set by the `predeploy` script), which makes the build upload source maps to Sentry using the `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` values in `.env`, then delete them from `build/` so they are never published. Nothing extra to do when deploying.
>
> - Ordinary builds (`npm run build`, `preview`, the E2E tests) generate **no** source maps and upload nothing.
> - If the token is missing, or the upload fails (bad token, offline), the deploy **stops with an error** instead of publishing a site with unreadable Sentry traces or public `.map` files.
> - To confirm after a deploy: Sentry → Releases should show a new release with source maps.

## Security

- **Content-Security-Policy.** `vite.config.mts` (`cspPlugin`) injects a CSP `<meta>` tag into the **production build only**; the dev server doesn't have one, because React Fast Refresh needs inline scripts. Inline scripts such as the Google Analytics bootstrap are allowed by hash, so there is no `'unsafe-inline'` for scripts. **If you add a new third-party host** (analytics, fonts, CDN, a different S3 region or bucket URL, a different Sentry region), add it to the matching directive in `cspPlugin`, then run `npm run test:e2e:prod`; the "no CSP violations" test will fail if something is still blocked.
- **Fonts are self-hosted** via `@fontsource` packages (no Google Fonts requests).
- **Sentry collects no user info, cookies, bodies or query strings**, and no headers except User-Agent (`dataCollection` in `src/index.tsx`). Its defaults collect all of them, so re-check new options after a major upgrade.
- **Source maps** are uploaded to Sentry and never published (see the deploy note above).
- **Secrets** live in `.env`, which is gitignored. `VITE_`-prefixed variables are embedded in the public bundle by design (the Sentry DSN is public); `SENTRY_AUTH_TOKEN` must never get a `VITE_` prefix.
- **Dependencies:** run `npm audit` as part of the annual update.

## Tech Stack

### Core
- **React 19** - UI framework
- **TypeScript 6** - Type safety
- **Vite 8** - Build tool and dev server
- **React Router 8** - Hash-based routing
- **Sentry 11** - Error tracking
- **vite-plugin-svgr** - SVG as React components

### Testing
- **Vitest 5** - Unit test runner (compatible with Vite)
- **React Testing Library** - Component testing utilities
- **jsdom** - DOM environment for testing
- **@vitest/coverage-v8** - Code coverage reporting
- **Playwright 1.66** - E2E testing framework with real browsers

## Configuration Files

- `vite.config.mts` - Vite build configuration, Sentry source map upload (deploy builds only), and the production CSP
- `vitest.config.mts` - Vitest test configuration
- `playwright.config.ts` - Playwright E2E configuration (dev + production-build projects)
- `tsconfig.json` - TypeScript configuration for source code
- `tsconfig.node.json` - TypeScript configuration for Vite config
- `eslint.config.mjs` - ESLint rules (flat config)
- `index.html` - Entry point (Vite uses this directly)
- `.env` / `.env.example` - Sentry settings (`.env` is gitignored)
- `.nvmrc` - Node.js version for nvm
- `.node-version` - Node.js version for other version managers (fnm, asdf, etc.)
- `docs/new-mix-scripts.md` - How to use the new mix scripts
- `docs/testing_plan.md` - Testing strategy and conventions
- `docs/e2e-testing.md` - E2E testing guide with Playwright
- `docs/SENTRY_SETUP.md` - Sentry error tracking setup guide
- `docs/SENTRY_IMPLEMENTATION_SUMMARY.md` - Technical implementation details

## Branches

- `main` - the live site's source
- `gh-pages` - the deployed build (written by `npm run deploy`; never edit by hand)
- `2020`, `2021`, ... - archive snapshots of the site at the end of each year
