import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import * as Sentry from '@sentry/react'
import { ErrorFallback, RouteErrorFallback } from './ErrorFallback'

vi.mock('@sentry/react', () => ({
  captureException: vi.fn(),
}))

describe('ErrorFallback', () => {
  it('renders the error heading and a generic message', () => {
    render(<ErrorFallback error={new Error('boom')} />)

    expect(screen.getByText('Oops! Something went wrong')).toBeInTheDocument()
    expect(screen.getByText(/automatically reported/)).toBeInTheDocument()
  })

  it('shows "Try Again" only when resetError is provided', () => {
    const { rerender } = render(<ErrorFallback error={new Error('x')} />)
    expect(screen.queryByText('Try Again')).not.toBeInTheDocument()

    rerender(<ErrorFallback error={new Error('x')} resetError={() => {}} />)
    expect(screen.getByText('Try Again')).toBeInTheDocument()
  })

  it('calls resetError when "Try Again" is clicked', () => {
    const resetError = vi.fn()
    render(<ErrorFallback error={new Error('x')} resetError={resetError} />)

    fireEvent.click(screen.getByText('Try Again'))

    expect(resetError).toHaveBeenCalledTimes(1)
  })

  it('always offers a "Go to Home" button', () => {
    render(<ErrorFallback error={new Error('x')} />)

    expect(screen.getByText('Go to Home')).toBeInTheDocument()
  })

  it('shows error details in development, including the message', () => {
    render(<ErrorFallback error={new Error('specific failure')} />)

    expect(import.meta.env.DEV).toBe(true)
    expect(screen.getByText(/specific failure/)).toBeInTheDocument()
  })

  it('handles non-Error values without throwing', () => {
    render(<ErrorFallback error="just a string" />)

    expect(screen.getByText(/An unknown error occurred/)).toBeInTheDocument()
  })
})

describe('RouteErrorFallback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function Boom(): never {
    throw new Error('route exploded')
  }

  it('renders the fallback and reports the route error to Sentry', async () => {
    // React logs caught render errors to console.error; keep test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter([
      { path: '/', element: <Boom />, errorElement: <RouteErrorFallback /> },
    ])

    render(<RouterProvider router={router} />)

    expect(
      await screen.findByText('Oops! Something went wrong')
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'route exploded' }),
        { tags: { source: 'route-error' } }
      )
    })
  })
})
