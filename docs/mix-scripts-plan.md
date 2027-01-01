# Plan: scripts for preparing a new mix

**Status:** approved and built. This is the design record; for how to use the
scripts, see [new-mix-scripts.md](new-mix-scripts.md).

## Goal

One guided command that turns cover art and a folder of MP3s into everything the
site and S3 need. It applies to new mixes only. Past years are not touched.

## What you provide

Everything goes in one folder.

```
~/Downloads/2026/                  outside the repo
  front.png                    front cover (or front.jpg)
  back.png                     back cover (or back.jpg)
  mp3s/                        all the songs, any filenames
  data.json                    track list and mix details
```

- **Covers:** square, sRGB, 1500px or larger, exported from Photoshop. A
  maximum-quality `.jpg` also works.
- **MP3s:** never modified.
- **data.json:** copy `scripts/data.template.json` there and fill it in. This is
  the master copy. The scripts read it and never change it.

```json
{
 "year": 2026,
 "mixTitle": "TwentyTwentySix",
 "backgroundColor": "#000000",
 "textColor": "#ffffff",
 "spotify": "https://open.spotify.com/playlist/...",
 "tracks": [
  { "title": "First Song", "artist": "First Artist" }
 ]
}
```

Tracks go in mix order, which sets the track numbers. Leave out `src`. To
shorten a filename by hand, add your own `src` to that track.

## What the scripts produce

```
~/Downloads/2026/output/           safe to delete, rebuilt on each run
  tracks/                      upload to S3: 2026/tracks/
    01-Artist-Title.mp3
    ...
  TwentyTwentySix.zip          upload to S3: 2026/

<repo>/
  public/years/2026/
    front.jpg                  1200px, shown on the site
    back.jpg                   1200px, shown on the site
    data.json                  copy of yours with `src` added. Do not edit:
                               it is overwritten on each run
  src/Globals.ts               MAX_YEAR updated
```

## The scripts themselves

New code in the repo. You don't edit these to add a mix.

```
scripts/
  mix.mjs                      the command: runs the steps in order
  steps.mjs                    art, tagging, zip and verify
  names.mjs                    filename and matching rules (pure functions)
  names.test.mjs               tests for names.mjs
  data.template.json           skeleton data.json to copy
```

`create_track_names.js` is removed, since `names.mjs` replaces it.

## Running it

```
npm run mix -- 2026              all steps, in order
npm run mix -- 2026 art          one step: art, names, tag, zip or verify
```

`--dir <path>` overrides `~/Downloads/2026`.

The full run checks the inputs first and stops with a clear message if anything
is missing. It pauses for you twice: to confirm the track matches, and while you
upload to S3. You can stop and run it again. Everything in `output/` and the
repo copy of `data.json` is rebuilt from your inputs.

## Steps

### art
- Take each cover as either `.png` or `.jpg`: `front.png` or `front.jpg`, and
  `back.png` or `back.jpg`. The two may differ in format.
- Stop if a cover is missing, or if both formats of the same cover are there, so
  an old file is never used by mistake.
- Resize both covers to 1200x1200 JPEG and compress them into
  `public/years/2026/`. The size is a single setting in the script.
- Stop if a cover is smaller than 1200px. Warn if it is not square.

### names
- Write `public/years/2026/data.json`: a copy of yours with `src` added to each
  track, as `01-Artist-Title.mp3`.
- Accented letters become plain ones (é to e). Spaces and symbols are removed.
- A `src` you wrote yourself is kept. The rest are generated, so reordering
  tracks renumbers them.
- Every other step refreshes this copy first, so running one step on its own
  never works from old data.

### tag
- Match each file in `mp3s/` to a track, using its existing tags and filename.
- Show the matches and wait for your OK. Ask about any it is unsure of. Stop if
  the number of files and tracks differs.
- Make a temporary 600px thumbnail from the front cover, and delete it once
  the tracks are tagged.
- Write renamed copies to `output/tracks/` without re-encoding the audio.
- Clear all old tags and art, then write only:

| Tag | Value |
|---|---|
| Title, artist | from `data.json` |
| Album | `mixTitle` |
| Album artist | `Various Artists` |
| Compilation | yes |
| Track number | position / total, such as `1/15` |
| Year | `year` |
| Art | 600px copy of the front cover |

### zip
- Zip the tagged tracks into `output/<mixTitle>.zip`, without folders or macOS
  hidden files.

### (you) upload
- `output/tracks/` to S3 `mix.suraiyahossain.com/2026/tracks/`
- the zip to `mix.suraiyahossain.com/2026/`

### verify
- Check that every track and the zip are reachable on S3, and that their sizes
  match the local files.
- Check that the Spotify link is filled in.
- Only if all pass, set `MAX_YEAR` in `src/Globals.ts`.

Then you preview (`npm run build && npm run preview`) and run `npm run deploy`,
as now. The scripts never upload, commit or deploy.

## Tools

- Already on your Mac: Node, `sips`, `ffmpeg`, `zip`.
- One to install: `brew install mozjpeg`, for compression close to TinyPNG.
- No new npm packages.

## Tests

`scripts/names.test.mjs` covers filename generation and matching, and runs with
`npm run test:run`. The other steps are checked by running them.

## How I would verify the build

1. Work on a branch.
2. Run the whole flow on copies of a few 2025 tracks and covers, in a temporary
   folder.
3. Read the tags back to confirm each one, including the compilation flag.
4. Run `verify` against the 2025 files already on S3, without changing
   `MAX_YEAR` or 2025's data.
5. Run lint and the existing tests.

You would then check one tagged file in your music player.

## Other changes

- `package.json`: add the `mix` script.
- `eslint.config.mjs`: let lint understand the Node scripts.
- `README.md`: replace the manual steps under "Adding a new year".

## Not included

- Uploading to S3 (you do this by hand).
- Reading the track list off the back cover (ask Claude, then check it).
- Retagging past years.
- WebP images.
