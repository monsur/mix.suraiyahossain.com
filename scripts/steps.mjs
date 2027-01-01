// The steps that turn the inputs in ~/Downloads/<year> into a new mix.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildMixData, matchTracks } from './names.mjs'

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CJPEG = '/opt/homebrew/opt/mozjpeg/bin/cjpeg'
const SRGB = '/System/Library/ColorSync/Profiles/sRGB Profile.icc'
const S3 = 'https://s3.amazonaws.com/mix.suraiyahossain.com'

const ART_SIZE = 1200 // covers shown on the site
const THUMBNAIL_SIZE = 600 // art embedded in each MP3
const JPEG_QUALITY = 82

const run = (command, args) =>
  execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

const yearDir = (mix) => path.join(REPO, 'public', 'years', String(mix.year))
const tracksDir = (mix) => path.join(mix.dir, 'output', 'tracks')
const zipPath = (mix, data) => path.join(mix.dir, 'output', `${data.mixTitle}.zip`)

function withTempDir(work) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mix-'))
  const done = () => fs.rmSync(tmp, { recursive: true, force: true })
  return Promise.resolve()
    .then(() => work(tmp))
    .finally(done)
}

/** Write the repo's data.json from yours. Every step starts with this. */
export function names(mix) {
  const input = path.join(mix.dir, 'data.json')
  if (!fs.existsSync(input)) {
    throw new Error(`Missing ${input} (copy scripts/data.template.json there)`)
  }
  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(input, 'utf8'))
  } catch (error) {
    throw new Error(`${input} is not valid JSON: ${error.message}`, { cause: error })
  }
  const data = buildMixData(parsed, mix.year)
  fs.mkdirSync(yearDir(mix), { recursive: true })
  fs.writeFileSync(path.join(yearDir(mix), 'data.json'), JSON.stringify(data, null, 1) + '\n')
  return data
}

function findCover(mix, side) {
  const found = ['png', 'jpg']
    .map((ext) => path.join(mix.dir, `${side}.${ext}`))
    .filter((file) => fs.existsSync(file))
  if (found.length === 0) throw new Error(`Missing ${side}.png or ${side}.jpg in ${mix.dir}`)
  if (found.length === 2) {
    throw new Error(`Both ${side}.png and ${side}.jpg are in ${mix.dir}. Delete the one you don't want.`)
  }

  const info = run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', found[0]])
  const width = Number(/pixelWidth: (\d+)/.exec(info)?.[1])
  const height = Number(/pixelHeight: (\d+)/.exec(info)?.[1])
  if (!(Math.min(width, height) >= ART_SIZE)) {
    throw new Error(`${found[0]} is ${width}x${height}. It needs to be at least ${ART_SIZE}px.`)
  }
  if (width !== height) console.warn(`  Warning: ${found[0]} is not square (${width}x${height}).`)
  return found[0]
}

function resizeToJpeg(source, size, target, tmp) {
  if (!fs.existsSync(CJPEG)) throw new Error('mozjpeg is not installed: brew install mozjpeg')
  const resized = path.join(tmp, 'resized.png')
  run('sips', ['-s', 'format', 'png', '--matchTo', SRGB, '-Z', String(size), source, '--out', resized])
  run(CJPEG, ['-quality', String(JPEG_QUALITY), '-outfile', target, resized])
}

export async function art(mix) {
  names(mix)
  // Check both before writing either.
  const covers = ['front', 'back'].map((side) => [side, findCover(mix, side)])
  await withTempDir((tmp) => {
    for (const [side, source] of covers) {
      const target = path.join(yearDir(mix), `${side}.jpg`)
      resizeToJpeg(source, ART_SIZE, target, tmp)
      console.log(`  ${side}.jpg  ${Math.round(fs.statSync(target).size / 1024)} KB`)
    }
  })
}

function readMp3(file) {
  const out = run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', file])
  const tags = Object.fromEntries(
    Object.entries(JSON.parse(out).format.tags ?? {}).map(([k, v]) => [k.toLowerCase(), v])
  )
  return { path: file, name: path.basename(file), title: tags.title, artist: tags.artist }
}

export function listMp3s(mix) {
  const dir = path.join(mix.dir, 'mp3s')
  if (!fs.existsSync(dir)) throw new Error(`Missing folder ${dir}`)
  // Names starting with "." include the "._" files macOS leaves on some drives.
  return fs
    .readdirSync(dir)
    .filter((name) => /\.mp3$/i.test(name) && !name.startsWith('.'))
    .sort()
    .map((name) => path.join(dir, name))
}

function checkCount(files, tracks) {
  if (files.length !== tracks.length) {
    throw new Error(
      `data.json has ${tracks.length} tracks but mp3s/ has ${files.length} MP3s:\n  ` +
        files.map((f) => path.basename(f)).join('\n  ')
    )
  }
}

// Returns the file for each track, once you have agreed to all of them.
async function confirmMatches(files, tracks, ask) {
  const matches = matchTracks(files, tracks)
  const chosen = matches.map((m) => (m.sure ? m.file : null))
  const label = (t) => `${String(t + 1).padStart(2, '0')}  ${tracks[t].title} - ${tracks[t].artist}`

  const choose = async (t, suggestion) => {
    console.log(`\nWhich file is ${label(t)}?`)
    files.forEach((file, i) => {
      const owner = chosen.indexOf(file)
      const note = owner >= 0 && owner !== t ? `  (now track ${owner + 1})` : ''
      console.log(`  ${String(i + 1).padStart(2)}) ${file.name}${note}`)
    })
    const hint = suggestion ? ` [${files.indexOf(suggestion) + 1}]` : ''
    for (;;) {
      const answer = (await ask(`File number${hint}: `)).trim()
      const file = answer ? files[Number(answer) - 1] : suggestion
      if (!file) continue
      // Taking another track's file swaps the two.
      const owner = chosen.indexOf(file)
      if (owner >= 0 && owner !== t) chosen[owner] = chosen[t]
      chosen[t] = file
      return
    }
  }

  for (let t = 0; t < tracks.length; t++) {
    const guess = matches[t].file
    if (!chosen[t]) await choose(t, guess && !chosen.includes(guess) ? guess : undefined)
  }

  for (;;) {
    console.log('')
    tracks.forEach((_, t) => console.log(`  ${label(t)}\n        <- ${chosen[t]?.name ?? '(none)'}`))
    const answer = (await ask('\nWrite these? y = yes, n = cancel, or a track number to change: '))
      .trim()
      .toLowerCase()
    if (answer === 'n') throw new Error('Cancelled. Nothing was tagged.')
    if (answer === 'y') {
      if (chosen.every(Boolean)) return chosen
      console.log('Every track needs a file first.')
    } else if (tracks[Number(answer) - 1]) {
      await choose(Number(answer) - 1, chosen[Number(answer) - 1] ?? undefined)
    }
  }
}

// ffmpeg can't write the "part of a compilation" frame that music players read,
// so add it to the ID3v2.3 tag it produced.
function markCompilation(file) {
  const data = fs.readFileSync(file)
  if (data.toString('latin1', 0, 3) !== 'ID3' || data[3] !== 3) {
    throw new Error(`No ID3v2.3 tag in ${file}`)
  }
  // Frame "TCMP": size 2, no flags, Latin-1 text "1".
  const frame = Buffer.from([...Buffer.from('TCMP'), 0, 0, 0, 2, 0, 0, 0, 0x31])
  // The tag size uses 7 bits of each of its 4 bytes.
  const size = data.subarray(6, 10).reduce((n, byte) => (n << 7) | byte, 0) + frame.length
  const header = Buffer.from(data.subarray(0, 10))
  for (let i = 0; i < 4; i++) header[6 + i] = (size >> (7 * (3 - i))) & 0x7f
  fs.writeFileSync(file, Buffer.concat([header, frame, data.subarray(10)]))
}

function writeTags(source, target, art, data, index) {
  const track = data.tracks[index]
  const tags = {
    title: track.title,
    artist: track.artist,
    album: data.mixTitle,
    album_artist: 'Various Artists',
    track: `${index + 1}/${data.tracks.length}`,
    date: String(data.year),
  }
  run('ffmpeg', [
    '-v', 'error', '-y',
    '-i', source,
    '-i', art,
    // Audio from the MP3 and the new picture only; both copied, not re-encoded.
    '-map', '0:a:0', '-map', '1:v:0', '-c', 'copy',
    '-map_metadata', '-1', '-map_chapters', '-1',
    ...Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]),
    '-metadata:s:v', 'title=Album cover',
    '-metadata:s:v', 'comment=Cover (front)',
    '-disposition:v', 'attached_pic',
    '-id3v2_version', '3',
    '-fflags', '+bitexact',
    target,
  ])
  markCompilation(target)
}

export async function tag(mix, ask) {
  const data = names(mix)
  const cover = findCover(mix, 'front')
  const paths = listMp3s(mix)
  checkCount(paths, data.tracks)
  const chosen = await confirmMatches(paths.map(readMp3), data.tracks, ask)

  await withTempDir((tmp) => {
    const thumbnail = path.join(tmp, 'thumbnail.jpg')
    resizeToJpeg(cover, THUMBNAIL_SIZE, thumbnail, tmp)
    fs.rmSync(tracksDir(mix), { recursive: true, force: true })
    fs.mkdirSync(tracksDir(mix), { recursive: true })
    data.tracks.forEach((track, i) => {
      writeTags(chosen[i].path, path.join(tracksDir(mix), track.src), thumbnail, data, i)
    })
  })
  console.log(`  ${data.tracks.length} tracks written to ${tracksDir(mix)}`)
}

function taggedTracks(mix, data) {
  const files = data.tracks.map((t) => path.join(tracksDir(mix), t.src))
  const missing = files.filter((f) => !fs.existsSync(f))
  if (missing.length) {
    throw new Error(`Run the tag step first. Missing:\n  ${missing.join('\n  ')}`)
  }
  return files
}

export function zip(mix) {
  const data = names(mix)
  const files = taggedTracks(mix, data)
  const target = zipPath(mix, data)
  fs.rmSync(target, { force: true })
  // -j: no folders. -X: no extra file attributes. -0: MP3s don't compress.
  run('zip', ['-q', '-j', '-X', '-0', target, ...files])
  console.log(`  ${target}  ${Math.round(fs.statSync(target).size / 1024 / 1024)} MB`)
}

async function checkRemote(url, file) {
  const response = await fetch(url, { method: 'HEAD' })
  if (!response.ok) return `not found (${response.status}): ${url}`
  const remote = Number(response.headers.get('content-length'))
  const local = fs.statSync(file).size
  if (remote !== local) return `size differs (S3 ${remote}, local ${local}): ${url}`
}

export async function verify(mix) {
  const data = names(mix)
  const files = taggedTracks(mix, data)
  const archive = zipPath(mix, data)
  if (!fs.existsSync(archive)) throw new Error('Run the zip step first.')

  const checks = data.tracks.map((t, i) => checkRemote(`${S3}/${data.year}/tracks/${t.src}`, files[i]))
  checks.push(checkRemote(`${S3}/${data.year}/${data.mixTitle}.zip`, archive))
  const problems = (await Promise.all(checks)).filter(Boolean)

  if (!/^https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]+/.test(data.spotify ?? '')) {
    problems.push('"spotify" in data.json is not a playlist link')
  }
  for (const side of ['front', 'back']) {
    if (!fs.existsSync(path.join(yearDir(mix), `${side}.jpg`))) {
      problems.push(`${side}.jpg is missing: run the art step`)
    }
  }
  if (problems.length) throw new Error(`Not ready:\n  ${problems.join('\n  ')}`)
  console.log(`  All ${data.tracks.length} tracks and the zip are on S3.`)

  const globals = path.join(REPO, 'src', 'Globals.ts')
  const source = fs.readFileSync(globals, 'utf8')
  const max = /MAX_YEAR = (\d+);/.exec(source)
  if (!max) throw new Error('Could not find MAX_YEAR in src/Globals.ts')
  if (data.year > Number(max[1])) {
    fs.writeFileSync(globals, source.replace(max[0], `MAX_YEAR = ${data.year};`))
    console.log(`  MAX_YEAR set to ${data.year}.`)
  }
}

/** Fail early, before the long steps, if any input is missing or wrong. */
export function checkInputs(mix) {
  const data = names(mix)
  findCover(mix, 'front')
  findCover(mix, 'back')
  checkCount(listMp3s(mix), data.tracks)
  return data
}
