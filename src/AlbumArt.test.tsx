import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import AlbumArt from './AlbumArt'
import { mockTrackData } from './test/mocks/trackData'

// Mock child components
vi.mock('./AlbumArtSmall', () => ({
  default: ({ track, width }: any) => (
    <div data-testid="album-art-small">
      Small Album Art - Width: {width}
      <img src={track.albumArtFront} alt="small" />
    </div>
  ),
}))

vi.mock('./AlbumArtLarge', () => ({
  default: ({ track, width }: any) => (
    <div data-testid="album-art-large">
      Large Album Art - Width: {width}
      <img src={track.albumArtFront} alt="large" />
      <img src={track.albumArtBack} alt="large-back" />
    </div>
  ),
}))

describe('AlbumArt', () => {
  beforeEach(() => {
    // Reset window size
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1024,
    })
  })

  it('should render AlbumArtLarge when width >= 505px', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 600,
    })

    render(<AlbumArt track={mockTrackData} />)

    expect(screen.getByTestId('album-art-large')).toBeInTheDocument()
    expect(screen.queryByTestId('album-art-small')).not.toBeInTheDocument()
  })

  it('should render AlbumArtSmall when width < 505px', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 400,
    })

    render(<AlbumArt track={mockTrackData} />)

    expect(screen.getByTestId('album-art-small')).toBeInTheDocument()
    expect(screen.queryByTestId('album-art-large')).not.toBeInTheDocument()
  })

  it('should render AlbumArtLarge at exactly 505px (breakpoint)', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 505,
    })

    render(<AlbumArt track={mockTrackData} />)

    expect(screen.getByTestId('album-art-large')).toBeInTheDocument()
    expect(screen.queryByTestId('album-art-small')).not.toBeInTheDocument()
  })

  it('should render AlbumArtSmall just below breakpoint', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 504,
    })

    render(<AlbumArt track={mockTrackData} />)

    expect(screen.getByTestId('album-art-small')).toBeInTheDocument()
    expect(screen.queryByTestId('album-art-large')).not.toBeInTheDocument()
  })

  it('should pass track prop to child component', () => {
    render(<AlbumArt track={mockTrackData} />)

    const img = screen.getByAltText('large')
    expect(img).toHaveAttribute('src', mockTrackData.albumArtFront)
  })

  it('should pass width to child component', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 800,
    })

    render(<AlbumArt track={mockTrackData} />)

    expect(screen.getByText(/Width: 800/)).toBeInTheDocument()
  })

  it('should set up resize event listener', () => {
    const addEventListenerSpy = vi.spyOn(window, 'addEventListener')

    render(<AlbumArt track={mockTrackData} />)

    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'resize',
      expect.any(Function)
    )

    addEventListenerSpy.mockRestore()
  })

  it('should update width and re-render when window is resized', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 600,
    })

    const { rerender } = render(<AlbumArt track={mockTrackData} />)

    // Initially renders large version
    expect(screen.getByTestId('album-art-large')).toBeInTheDocument()
    expect(screen.queryByTestId('album-art-small')).not.toBeInTheDocument()

    // Simulate resize to small viewport
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 400,
    })

    // Trigger the resize event with act() to avoid warnings
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })

    // Force re-render to see the effect
    rerender(<AlbumArt track={mockTrackData} />)

    // Should switch to small version
    expect(screen.getByTestId('album-art-small')).toBeInTheDocument()
    expect(screen.queryByTestId('album-art-large')).not.toBeInTheDocument()
  })

  it('should pick up a resize that happened before the listener was attached', () => {
    // Simulates the window being resized after the first render read
    // innerWidth but before the resize listener was registered.
    let reads = 0
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      get: () => (reads++ === 0 ? 1024 : 400),
    })

    render(<AlbumArt track={mockTrackData} />)

    expect(screen.getByTestId('album-art-small')).toBeInTheDocument()
    expect(screen.queryByTestId('album-art-large')).not.toBeInTheDocument()
  })

  it('should remove its resize listener on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')

    const { unmount } = render(<AlbumArt track={mockTrackData} />)
    const added = add.mock.calls.find(([type]) => type === 'resize')![1]
    unmount()

    expect(remove).toHaveBeenCalledWith('resize', added)
    add.mockRestore()
    remove.mockRestore()
  })
})
