import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, fireEvent, waitFor } from '@testing-library/react'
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

type MockAudio = {
  play: ReturnType<typeof vi.fn>
  pause: ReturnType<typeof vi.fn>
  currentTime: number
  src: string
  onended: (() => void) | null
  onerror: (() => void) | null
}

describe('Player audio events', () => {
  let audio: MockAudio
  let setPos: ReturnType<typeof vi.fn>

  function renderPlayer(pos: number) {
    return render(
      <Player
        tracks={mockTrackList}
        currentTrackPos={pos}
        setCurrentTrackPos={setPos as unknown as (p: number) => void}
        textColor="#FFFFFF"
      />
    )
  }

  beforeEach(() => {
    vi.clearAllMocks()
    setPos = vi.fn()
    audio = {
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      currentTime: 0,
      src: '',
      onended: null,
      onerror: null,
    }
    global.Audio = function () {
      return audio
    } as unknown as typeof Audio
  })

  describe('when a track ends', () => {
    it('advances to the next track', () => {
      renderPlayer(0)

      audio.onended?.()

      expect(setPos).toHaveBeenCalledWith(1)
    })

    it('wraps back to the first track after the last one', () => {
      renderPlayer(mockTrackList.length - 1)

      audio.onended?.()

      expect(setPos).toHaveBeenCalledWith(0)
    })

    it('stops playback after the last track', async () => {
      const { container } = renderPlayer(mockTrackList.length - 1)
      fireEvent.click(container.querySelector('.playPause svg')!)
      await waitFor(() => expect(audio.play).toHaveBeenCalled())
      audio.pause.mockClear()

      audio.onended?.()

      await waitFor(() => expect(audio.pause).toHaveBeenCalled())
    })

    it('uses the latest track position after a re-render', () => {
      const { rerender } = renderPlayer(0)
      rerender(
        <Player
          tracks={mockTrackList}
          currentTrackPos={1}
          setCurrentTrackPos={setPos as unknown as (p: number) => void}
          textColor="#FFFFFF"
        />
      )

      audio.onended?.()

      // Position 1 is the last track, so it should wrap to 0 (not advance to 2).
      expect(setPos).toHaveBeenCalledWith(0)
    })

    it('detaches the handler on unmount', () => {
      const { unmount } = renderPlayer(0)
      expect(audio.onended).toBeTypeOf('function')

      unmount()

      expect(audio.onended).toBeNull()
      expect(audio.onerror).toBeNull()
    })
  })

  describe('when audio fails to load', () => {
    it('reports the error to Sentry and Logger with track context', () => {
      renderPlayer(0)

      audio.onerror?.()

      const track = mockTrackList[0]
      expect(Logger.error).toHaveBeenCalledWith(
        'Player',
        'audio-error',
        `Audio playback error: ${track.url}`,
        track.year
      )
      expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: { component: 'Player', errorType: 'audio-playback' },
          extra: expect.objectContaining({ trackUrl: track.url }),
        })
      )
    })

    it('reports the currently selected track after the position changes', () => {
      const { rerender } = renderPlayer(0)
      rerender(
        <Player
          tracks={mockTrackList}
          currentTrackPos={1}
          setCurrentTrackPos={setPos as unknown as (p: number) => void}
          textColor="#FFFFFF"
        />
      )

      audio.onerror?.()

      expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          extra: expect.objectContaining({ trackUrl: mockTrackList[1].url }),
        })
      )
    })
  })

  describe('when play() is rejected', () => {
    async function clickPlay() {
      const { container } = renderPlayer(0)
      fireEvent.click(container.querySelector('.playPause svg')!)
      await waitFor(() => expect(audio.play).toHaveBeenCalled())
    }

    it('reports the failure once and does not leave an unhandled rejection', async () => {
      const unhandled = vi.fn()
      process.on('unhandledRejection', unhandled)
      audio.play.mockRejectedValue(
        Object.assign(new Error('not allowed'), { name: 'NotAllowedError' })
      )

      await clickPlay()
      await waitFor(() => expect(Sentry.captureException).toHaveBeenCalledTimes(1))
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(Logger.error).toHaveBeenCalledWith(
        'Player',
        'play-error',
        'not allowed',
        mockTrackList[0].year
      )
      expect(unhandled).not.toHaveBeenCalled()
      process.off('unhandledRejection', unhandled)
    })

    it('ignores AbortError (user navigated away mid-play)', async () => {
      audio.play.mockRejectedValue(
        Object.assign(new Error('aborted'), { name: 'AbortError' })
      )

      await clickPlay()
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(Sentry.captureException).not.toHaveBeenCalled()
      expect(Logger.error).not.toHaveBeenCalled()
    })
  })
})
