// Filename and matching rules for a new mix. Pure functions, no file access.

// Letters that have no accent to strip off.
const SPECIAL = { ß: 'ss', æ: 'ae', Æ: 'AE', ø: 'o', Ø: 'O', œ: 'oe', Œ: 'OE', đ: 'd', Đ: 'D', ł: 'l', Ł: 'L' }

const plain = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[ßæÆøØœŒđĐłŁ]/g, (c) => SPECIAL[c])

const slug = (text) => plain(text).replace(/[^A-Za-z0-9]/g, '')

/** "01-Artist-Title.mp3" for the track at this position (starting at 0). */
export function srcFor(index, { artist, title }) {
  return `${String(index + 1).padStart(2, '0')}-${slug(artist)}-${slug(title)}.mp3`
}

/** The data.json to publish: the input, with `src` added to every track. */
export function buildMixData(input, year) {
  const problems = []
  if (input.year !== year) problems.push(`"year" must be ${year}`)
  if (!/^[A-Za-z0-9_-]+$/.test(input.mixTitle ?? '')) {
    problems.push('"mixTitle" must be letters and numbers only, such as TwentyTwentySix')
  }
  if (!Array.isArray(input.tracks) || input.tracks.length === 0) {
    problems.push('"tracks" is empty')
  }

  const seen = new Set()
  const tracks = (input.tracks ?? []).map((track, i) => {
    if (!track.title?.trim() || !track.artist?.trim()) {
      problems.push(`track ${i + 1} needs a title and an artist`)
      return track
    }
    const src = track.src || srcFor(i, track)
    // A name in a non-Latin script leaves nothing behind once cleaned.
    if (!track.src && (!slug(track.title) || !slug(track.artist))) {
      problems.push(`track ${i + 1}: add your own "src", none can be made from its name`)
    } else if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]*\.mp3$/.test(src)) {
      problems.push(`track ${i + 1}: "src" may use only letters, numbers, - _ . and must end in .mp3`)
    }
    if (seen.has(src)) problems.push(`track ${i + 1}: "${src}" is used twice`)
    seen.add(src)
    return { ...track, src }
  })

  if (problems.length) throw new Error(`data.json:\n  ${problems.join('\n  ')}`)
  return { ...input, tracks }
}

// Lower-case words, without punctuation, accents, "(feat. ...)" or "Remastered".
const words = (text = '') => {
  const clean = (t) =>
    plain(t)
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  const trimmed = text
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .replace(/\b(feat|ft)\b\.?.*$/i, ' ')
    .replace(/\bremaster(ed)?\b/gi, ' ')
  // A title that is entirely in brackets would otherwise vanish.
  return (clean(trimmed) || clean(text)).split(' ').filter(Boolean)
}

const containsWords = (haystack, needle) =>
  needle.length > 0 && ` ${haystack.join(' ')} `.includes(` ${needle.join(' ')} `)

// How well one file fits one track. `title` is the part that has to be there.
function score(file, track) {
  const title = words(track.title)
  const artist = words(track.artist)
  const tagTitle = words(file.title)
  const name = words(file.name.replace(/\.mp3$/i, ''))
  const everything = [...tagTitle, ...words(file.artist), ...name]

  let titleScore = 0
  if (tagTitle.join('') === title.join('') && title.length) titleScore = 10
  else if (containsWords(tagTitle, title) || containsWords(name, title)) titleScore = 7
  else if (title.join('').length >= 5 && name.join('').includes(title.join(''))) titleScore = 6
  else if (title.length) {
    titleScore = (4 * title.filter((w) => everything.includes(w)).length) / title.length
  }

  const joined = everything.join('')
  const found = artist.filter((w) => everything.includes(w) || (w.length >= 4 && joined.includes(w)))
  const artistScore = artist.length ? (4 * found.length) / artist.length : 0

  return { title: titleScore, total: titleScore + artistScore }
}

/**
 * Pair each track with at most one file. Returns one entry per track:
 * { file, sure }. `file` is null when nothing resembles the track, and `sure`
 * is false whenever another pairing would be nearly as good.
 */
export function matchTracks(files, tracks) {
  const scores = tracks.map((track) => files.map((file) => score(file, track)))
  const pairs = scores
    .flatMap((row, t) => row.map((s, f) => ({ t, f, ...s })))
    .filter((p) => p.total >= 3)
    .sort((a, b) => b.total - a.total)

  const result = tracks.map(() => ({ file: null, sure: false }))
  const used = new Set()
  for (const { t, f, title, total } of pairs) {
    if (result[t].file || used.has(f)) continue
    const rivals = [
      ...scores[t].filter((_, other) => other !== f),
      ...scores.filter((_, other) => other !== t).map((row) => row[f]),
    ].map((s) => s.total)
    result[t] = { file: files[f], sure: title >= 6 && total - Math.max(0, ...rivals) >= 2 }
    used.add(f)
  }
  return result
}
