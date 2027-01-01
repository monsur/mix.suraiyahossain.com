# New mix scripts

These scripts turn cover art and a folder of MP3s into everything the site and
S3 need for a new year. For the short version, see
[Adding a new year](../README.md#adding-a-new-year) in the README.

## Setup

macOS only, since the art step uses `sips`.

```bash
brew install ffmpeg mozjpeg
```

Node comes from `.nvmrc`, and `zip` is built into macOS. The script expects
`cjpeg` at `/opt/homebrew/opt/mozjpeg/bin/cjpeg` (the Apple silicon Homebrew
location).

## Inputs

Everything goes in `~/Downloads/{YEAR}/`:

```
~/Downloads/2026/
  front.png        or front.jpg
  back.png         or back.jpg
  mp3s/            one MP3 per track, any filenames
  data.json        track list and mix details
```

**Covers.** Export from Photoshop with File → Export → Export As: PNG, with
**Convert to sRGB** ticked. Square, 1500px or larger is best. Anything under
1200px is rejected. Keep only one format of each cover.

**MP3s.** Never modified. There must be exactly as many as there are tracks.
Files whose names start with `.` are ignored.

**data.json.** Copy [scripts/data.template.json](../scripts/data.template.json)
and fill it in:

| Field | Notes |
|---|---|
| `year` | Must match the year on the command line |
| `mixTitle` | Letters, numbers, `-` and `_` only. Names the zip and the album |
| `backgroundColor`, `textColor` | The site currently ignores these |
| `spotify` | Playlist link. `verify` requires it |
| `tracks` | `title` and `artist` for each, in mix order |
| `tracks[].src` | Optional. Your own filename, if you want a shorter one |

This is the master copy. Each step writes `public/years/{YEAR}/data.json` from
it, adding `src` to every track, so **don't edit the copy in the repo**.

## Running

```bash
npm run mix -- 2026                      # everything, in order
npm run mix -- 2026 tag                  # one step
npm run mix -- 2026 --dir ~/elsewhere    # inputs in another folder
```

The full run checks your inputs, then runs `art`, `tag` and `zip`, waits while
you upload, and runs `verify`. It is safe to stop and run again.

| Step | Reads | Writes |
|---|---|---|
| `names` | your `data.json` | the repo's `data.json` |
| `art` | covers | `public/years/{YEAR}/front.jpg` and `back.jpg` (1200px) |
| `tag` | `mp3s/`, front cover | `output/tracks/` |
| `zip` | `output/tracks/` | `output/{mixTitle}.zip` |
| `verify` | `output/`, S3 | `MAX_YEAR` in `src/Globals.ts` |

`output/` is inside `~/Downloads/{YEAR}/`. `tag` deletes and rebuilds
`output/tracks/`, and `zip` replaces the zip.

### Filenames

`NN-Artist-Title.mp3`, such as `03-JapaneseBreakfast-MyBabyGotNothingatAll.mp3`.
Accented letters become plain ones, and spaces and symbols are removed.
Capitals are kept as typed. If a name has no Latin letters or numbers, add your
own `src`.

### Matching

`tag` uses each MP3's existing title and artist tags, and its filename, to find
its track. It ignores capitals, punctuation, accents, bracketed text, "feat."
and "Remastered".

1. It asks about any file it isn't sure of. Type the file's number, or press
   Enter to accept the suggestion in brackets.
2. It then lists every pairing. Answer `y` to write the files, `n` to cancel, or
   a track number to change that track. Choosing another track's file swaps
   them.

### Tags written

All existing tags and art are removed. The audio is copied, not re-encoded.

| Tag | Value |
|---|---|
| Title, artist | from `data.json` |
| Album | `mixTitle` |
| Album artist | `Various Artists` |
| Compilation | yes |
| Track number | position / total |
| Year | `year` |
| Art | 600px copy of the front cover |

### Upload

Upload by hand to the S3 bucket `mix.suraiyahossain.com`:

- `output/tracks/*` to `{YEAR}/tracks/`
- `output/{mixTitle}.zip` to `{YEAR}/`

`verify` then checks that each file is reachable and the same size as your local
copy, that the Spotify link is filled in and that both covers exist. Only if all
of that passes does it raise `MAX_YEAR`.

`verify` compares against `output/`, so don't rebuild the tracks or zip between
uploading and verifying without uploading them again.

The scripts never upload, commit or deploy.

## Troubleshooting

| Message | What to do |
|---|---|
| `Missing .../data.json` | Copy the template into `~/Downloads/{YEAR}/` |
| `Both front.png and front.jpg are in ...` | Delete the one you don't want |
| `... is 900x900. It needs to be at least 1200px.` | Export a larger cover |
| `data.json has 15 tracks but mp3s/ has 14 MP3s` | Add or remove files, or fix the track list |
| `mozjpeg is not installed` | `brew install mozjpeg` |
| `not found (403)` from `verify` | The file is missing or misnamed on S3. Names are case-sensitive |
| `size differs` from `verify` | Upload that file again |

## Changing the scripts

| File | Contents |
|---|---|
| [scripts/mix.mjs](../scripts/mix.mjs) | Command line and step order |
| [scripts/steps.mjs](../scripts/steps.mjs) | The steps. Art sizes and JPEG quality are constants at the top |
| [scripts/names.mjs](../scripts/names.mjs) | Filename and matching rules |
| [scripts/names.test.mjs](../scripts/names.test.mjs) | Tests, run by `npm run test:run` |

Only `names.mjs` has automated tests. After changing `steps.mjs`, try it on
copies of a past year's files, using a copy of the repo so the site's data isn't
overwritten.
