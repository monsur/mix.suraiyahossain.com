import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, fireEvent, waitFor, act } from '@testing-library/react'
import * as Sentry from '@sentry/react'
import Player from './Player'
import Logger from './Logger'
import { mockTrackList } from './test/mocks/trackData'

vi.mock('@sentry/react', () => ({
  captureException: vi.fn(),
  addBreadcrumb: vi.fn(),
}))

vi.mock('./Logger', () => ({
  default: { log: vi.fn(), error: vi.fn() },
}))

type Handler = (() => void) | null

/** A minimal HTMLAudioElement stand-in with the state the Player reads. */
function createAudio() {
  const srcAssignments: string[] = []
  let src = ''
  const audio = {
    paused: true,
    ended: false,
    currentTime: 0,
    onended: null as Handler,
    onerror: null as Handler,
    onplay: null as Handler,
    onpause: null as Handler,
    play: vi.fn(),
    pause: vi.fn(),
    srcAssignments,
    get src() {
      return src
    },
    set src(value: string) {
      src = value
      srcAssignments.push(value)
    },
  }
  audio.play.mockImplementation(() => {
    audio.paused = false
    return Promise.resolve()
  })
  audio.pause.mockImplementation(() => {
    audio.paused = true
  })
  return audio
}

describe('Player playback state and lifecycle', () => {
  let audio: ReturnType<typeof createAudio>
  let setPos: ReturnType<typeof vi.fn>

  const tracks = mockTrackList
  const playerProps = (pos: number) => ({
    tracks,
    currentTrackPos: pos,
    setCurrentTrackPos: setPos as unknown as (p: number) => void,
    textColor: '#FFFFFF',
  })
  const playPauseButton = (c: HTMLElement) => c.querySelector('.playPause svg')!
  const isShowingPause = (c: HTMLElement) =>
    // The pause icon is drawn from a different SVG than the play icon.
    playPauseButton(c).innerHTML !== idleIcon

  let idleIcon = ''

  beforeEach(() => {
    vi.clearAllMocks()
    setPos = vi.fn()
    audio = createAudio()
    global.Audio = function () {
      return audio
    } as unknown as typeof Audio
  })

  function renderIdle(pos = 0) {
    const utils = render(<Player {...playerProps(pos)} />)
    idleIcon = playPauseButton(utils.container).innerHTML
    return utils
  }

  async function startPlaying(container: HTMLElement) {
    fireEvent.click(playPauseButton(container))
    await waitFor(() => expect(audio.play).toHaveBeenCalled())
    await waitFor(() => expect(isShowingPause(container)).toBe(true))
  }

  describe('re-rendering while playing (regression: cleanup paused on every render)', () => {
    it('does not pause when the component re-renders', async () => {
      const { container, rerender } = renderIdle()
      await startPlaying(container)
      audio.pause.mockClear()

      rerender(<Player {...playerProps(0)} />)
      rerender(<Player {...playerProps(0)} textColor="#000000" />)

      expect(audio.pause).not.toHaveBeenCalled()
      expect(audio.paused).toBe(false)
      expect(isShowingPause(container)).toBe(true)
    })

    it('still pauses on unmount', async () => {
      const { container, unmount } = renderIdle()
      await startPlaying(container)
      audio.pause.mockClear()

      unmount()

      expect(audio.pause).toHaveBeenCalledTimes(1)
    })
  })

  describe('staying in sync with the real audio state', () => {
    it('shows "play" again when something else pauses the audio', async () => {
      const { container } = renderIdle()
      await startPlaying(container)

      // e.g. headphones unplugged, lock-screen pause, phone call.
      audio.paused = true
      act(() => audio.onpause?.())

      await waitFor(() => expect(isShowingPause(container)).toBe(false))
    })

    it('shows "pause" when something else starts the audio', async () => {
      const { container } = renderIdle()
      expect(isShowingPause(container)).toBe(false)

      // e.g. media key / lock-screen play.
      audio.paused = false
      act(() => audio.onplay?.())

      await waitFor(() => expect(isShowingPause(container)).toBe(true))
      await waitFor(() => expect(audio.play).toHaveBeenCalled())
    })

    it('ignores a stale play event that arrives after we have already paused', async () => {
      const { container } = renderIdle()
      await startPlaying(container)
      fireEvent.click(playPauseButton(container)) // user pauses
      await waitFor(() => expect(isShowingPause(container)).toBe(false))
      audio.play.mockClear()

      // A "play" event queued before the pause is delivered late.
      audio.paused = true
      act(() => audio.onplay?.())
      await act(async () => {})

      expect(isShowingPause(container)).toBe(false)
      expect(audio.play).not.toHaveBeenCalled()
    })

    it('ignores the pause event that comes with a track ending naturally', async () => {
      const { container } = renderIdle()
      await startPlaying(container)

      audio.paused = true
      audio.ended = true
      act(() => audio.onpause?.())

      expect(isShowingPause(container)).toBe(true)
    })

    it('ignores a stale pause event after playback has already resumed', async () => {
      const { container } = renderIdle()
      await startPlaying(container)

      audio.paused = false // resumed before the queued pause event was delivered
      act(() => audio.onpause?.())

      expect(isShowingPause(container)).toBe(true)
    })

    it('reverts to "play" when play() is rejected', async () => {
      audio.play.mockRejectedValue(
        Object.assign(new Error('blocked'), { name: 'NotAllowedError' })
      )
      const { container } = renderIdle()

      fireEvent.click(playPauseButton(container))

      await waitFor(() => expect(Sentry.captureException).toHaveBeenCalled())
      await waitFor(() => expect(isShowingPause(container)).toBe(false))
    })

    it('stays in the "playing" state when play() is aborted by a newer request', async () => {
      audio.play.mockRejectedValue(
        Object.assign(new Error('aborted'), { name: 'AbortError' })
      )
      const { container } = renderIdle()

      fireEvent.click(playPauseButton(container))
      await waitFor(() => expect(audio.play).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 20))

      expect(isShowingPause(container)).toBe(true)
      expect(Sentry.captureException).not.toHaveBeenCalled()
    })

    it('leaves the audio paused after the user presses pause', async () => {
      const { container } = renderIdle()
      await startPlaying(container)

      fireEvent.click(playPauseButton(container))

      await waitFor(() => expect(audio.pause).toHaveBeenCalled())
      expect(isShowingPause(container)).toBe(false)
    })
  })

  describe('auto-advance starts the next track synchronously (mobile reliability)', () => {
    it('loads and plays the next track inside the ended event, before any re-render', async () => {
      const { container } = renderIdle(0)
      await startPlaying(container)
      audio.play.mockClear()

      // No act()/waitFor: we assert on what happened *during* the event.
      audio.paused = true
      audio.ended = true
      audio.onended?.()

      expect(audio.src).toBe(tracks[1].url)
      expect(audio.play).toHaveBeenCalledTimes(1)
      expect(setPos).toHaveBeenCalledWith(1)
    })

    it('does not reload or restart the track once React catches up', async () => {
      const { container, rerender } = renderIdle(0)
      await startPlaying(container)
      audio.play.mockClear()
      audio.srcAssignments.length = 0

      audio.ended = true
      audio.onended?.() // starts track 2 itself
      audio.ended = false
      audio.paused = false // playing track 2
      rerender(<Player {...playerProps(1)} />) // parent applies the new position
      await act(async () => {})

      expect(audio.srcAssignments).toEqual([tracks[1].url]) // assigned once, not twice
      expect(audio.play).toHaveBeenCalledTimes(1) // not restarted
    })

    it('does not start playback when it was not playing', () => {
      renderIdle(0)

      audio.onended?.()

      expect(audio.src).toBe(tracks[1].url)
      expect(audio.play).not.toHaveBeenCalled()
    })

    it('pauses synchronously at the end of the playlist so a late play event cannot restart it', async () => {
      const { container } = renderIdle(tracks.length - 1)
      await startPlaying(container)
      audio.pause.mockClear()

      audio.onended?.() // no act(): everything below must already be true
      expect(audio.pause).toHaveBeenCalledTimes(1)
      expect(audio.paused).toBe(true)

      // The "play" event from the click is still in flight and arrives now.
      act(() => audio.onplay?.())
      await act(async () => {})

      expect(isShowingPause(container)).toBe(false)
    })

    it('stops and rewinds to the first track after the last one', async () => {
      const last = tracks.length - 1
      const { container, rerender } = renderIdle(last)
      await startPlaying(container)

      audio.paused = true
      audio.ended = true
      act(() => audio.onended?.())
      expect(setPos).toHaveBeenCalledWith(0)
      audio.play.mockClear()
      audio.ended = false
      rerender(<Player {...playerProps(0)} />)
      await act(async () => {})

      expect(isShowingPause(container)).toBe(false)
      expect(audio.src).toBe(tracks[0].url)
      expect(audio.play).not.toHaveBeenCalled()
    })
  })

  describe('manual track changes while playing', () => {
    it('loads the new track and keeps playing', async () => {
      const { container, rerender } = renderIdle(0)
      await startPlaying(container)
      audio.play.mockClear()

      rerender(<Player {...playerProps(1)} />)

      await waitFor(() => expect(audio.src).toBe(tracks[1].url))
      expect(audio.play).toHaveBeenCalledTimes(1)
      expect(Logger.log).toHaveBeenCalledWith(
        'Player', 'track', tracks[1].url, tracks[1].year
      )
    })

    it('loads the new track without playing when paused', async () => {
      const { rerender } = renderIdle(0)

      rerender(<Player {...playerProps(1)} />)

      await waitFor(() => expect(audio.src).toBe(tracks[1].url))
      expect(audio.play).not.toHaveBeenCalled()
    })
  })
})
