// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { buildMixData, matchTracks, srcFor } from './names.mjs'

const file = (name, title, artist) => ({ name, title, artist })

describe('srcFor', () => {
  it('numbers the track and removes spaces and symbols', () => {
    expect(srcFor(2, { artist: 'Japanese Breakfast', title: 'My Baby (Got Nothing at All)' })).toBe(
      '03-JapaneseBreakfast-MyBabyGotNothingatAll.mp3'
    )
  })

  it('turns accented letters into plain ones instead of dropping them', () => {
    expect(srcFor(0, { artist: 'Beyoncé & Mø', title: 'Déjà Vu' })).toBe('01-BeyonceMo-DejaVu.mp3')
  })
})

describe('buildMixData', () => {
  const input = {
    year: 2026,
    mixTitle: 'TwentyTwentySix',
    tracks: [{ title: 'One', artist: 'A' }, { title: 'Two', artist: 'B', src: '02-B-Short.mp3' }],
  }

  it('adds src, keeps a hand-written one and leaves the input alone', () => {
    const data = buildMixData(input, 2026)

    expect(data.tracks.map((t) => t.src)).toEqual(['01-A-One.mp3', '02-B-Short.mp3'])
    expect(input.tracks[0]).not.toHaveProperty('src')
  })

  it('reports what is wrong', () => {
    const bad = { year: 2025, mixTitle: 'oh no/..', tracks: [{ title: 'x', artist: '' }] }

    expect(() => buildMixData(bad, 2026)).toThrow(/"year"[\s\S]*"mixTitle"[\s\S]*track 1/)
  })

  it('rejects a src that would write outside the output folder', () => {
    const bad = { ...input, tracks: [{ title: 'One', artist: 'A', src: '../x.mp3' }] }

    expect(() => buildMixData(bad, 2026)).toThrow(/"src"/)
  })
})

describe('matchTracks', () => {
  const tracks = [
    { title: 'Holiday', artist: 'Stray Kids' },
    { title: 'Kill', artist: 'Star 99' },
    { title: 'Déjà Vu (feat. Someone)', artist: 'Beyoncé' },
  ]
  const names = (matches) => matches.map((m) => m.file?.name)

  it('pairs files by their tags, whatever order and names they have', () => {
    const files = [
      file('track07.mp3', 'Deja Vu', 'Beyonce'),
      file('a.mp3', 'Holiday', 'Stray Kids'),
      file('b.mp3', 'Kill - Remastered', 'Star 99'),
    ]
    const matches = matchTracks(files, tracks)

    expect(names(matches)).toEqual(['a.mp3', 'b.mp3', 'track07.mp3'])
    expect(matches.every((m) => m.sure)).toBe(true)
  })

  it('falls back to the filename when there are no tags', () => {
    const files = [
      file('star99_kill_final.mp3'),
      file('02 Beyonce - Deja Vu.mp3'),
      file('StrayKids-Holiday.mp3'),
    ]

    expect(names(matchTracks(files, tracks))).toEqual([
      'StrayKids-Holiday.mp3',
      'star99_kill_final.mp3',
      '02 Beyonce - Deja Vu.mp3',
    ])
  })

  it('is not sure when two files fit equally well', () => {
    const files = [file('Holiday.mp3', 'Holiday'), file('Holiday (1).mp3', 'Holiday')]
    const [match] = matchTracks(files, [tracks[0]])

    expect(match.sure).toBe(false)
  })

  it('does not guess for a file that resembles nothing', () => {
    const [match] = matchTracks([file('track01.mp3')], [tracks[0]])

    expect(match).toEqual({ file: null, sure: false })
  })
})
