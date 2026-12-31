import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, fireEvent, screen, act } from '@testing-library/react'
import { useLoaderData } from 'react-router-dom'
import Root from './Root'
import Globals from './Globals'
import { mockTrackList } from './test/mocks/trackData'

vi.mock('react-router-dom', () => ({
  useLoaderData: vi.fn(),
}))

vi.mock('./AlbumArt', () => ({ default: () => <div /> }))
vi.mock('./TrackInfo', () => ({ default: () => <div /> }))
vi.mock('./Links', () => ({ default: () => <div /> }))
vi.mock('./Navigation', () => ({ default: () => <div /> }))
vi.mock('./Footer', () => ({ default: () => <div /> }))
vi.mock('./Player', () => ({
  default: ({ currentTrackPos, setCurrentTrackPos }: {
    currentTrackPos: number
    setCurrentTrackPos: (p: number) => void
  }) => (
    <button onClick={() => setCurrentTrackPos(currentTrackPos + 1)}>Next</button>
  ),
}))

describe('Root next-track preloading', () => {
  let audio: { src: string; load: ReturnType<typeof vi.fn> }
  let originalPreload: boolean

  beforeEach(() => {
    vi.useFakeTimers()
    originalPreload = Globals.ENABLE_NEXT_TRACK_PRELOAD
    Globals.ENABLE_NEXT_TRACK_PRELOAD = true
    audio = { src: '', load: vi.fn() }
    global.Audio = function () {
      return audio
    } as unknown as typeof Audio
    vi.mocked(useLoaderData).mockReturnValue(mockTrackList)
  })

  afterEach(() => {
    Globals.ENABLE_NEXT_TRACK_PRELOAD = originalPreload
    vi.useRealTimers()
  })

  const ms = () => Globals.NEXT_TRACK_PRELOAD_SECONDS * 1000

  it('does not preload before the delay has elapsed', () => {
    render(<Root />)

    act(() => {
      vi.advanceTimersByTime(ms() - 1)
    })

    expect(audio.load).not.toHaveBeenCalled()
    expect(audio.src).toBe('')
  })

  it('preloads the next track after the delay', () => {
    render(<Root />)

    act(() => {
      vi.advanceTimersByTime(ms())
    })

    expect(audio.src).toBe(mockTrackList[1].url)
    expect(audio.load).toHaveBeenCalledTimes(1)
  })

  it('cancels a pending preload when the track changes first', () => {
    vi.mocked(useLoaderData).mockReturnValue([
      ...mockTrackList,
      { ...mockTrackList[1], url: 'https://example.test/third.mp3' },
    ])
    render(<Root />)

    act(() => {
      vi.advanceTimersByTime(ms() - 1000)
    })
    fireEvent.click(screen.getByText('Next')) // now on track 2; next is track 3
    act(() => {
      vi.advanceTimersByTime(ms())
    })

    expect(audio.src).toBe('https://example.test/third.mp3')
    expect(audio.load).toHaveBeenCalledTimes(1)
  })

  it('does not preload on the last track', () => {
    vi.mocked(useLoaderData).mockReturnValue([mockTrackList[0]])
    render(<Root />)

    act(() => {
      vi.advanceTimersByTime(ms() * 2)
    })

    expect(audio.load).not.toHaveBeenCalled()
  })

  it('does nothing when preloading is disabled', () => {
    Globals.ENABLE_NEXT_TRACK_PRELOAD = false
    render(<Root />)

    act(() => {
      vi.advanceTimersByTime(ms() * 2)
    })

    expect(audio.load).not.toHaveBeenCalled()
  })

  it('clears the pending timer on unmount', () => {
    const { unmount } = render(<Root />)

    unmount()
    act(() => {
      vi.advanceTimersByTime(ms() * 2)
    })

    expect(audio.load).not.toHaveBeenCalled()
  })
})
