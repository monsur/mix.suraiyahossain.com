import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as Sentry from '@sentry/react'
import Logger from './Logger'

vi.mock('@sentry/react', () => ({
  addBreadcrumb: vi.fn(),
}))

describe('Logger', () => {
  let gtag: ReturnType<typeof vi.fn>
  let consoleLog: ReturnType<typeof vi.spyOn>
  let consoleError: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    gtag = vi.fn()
    ;(window as unknown as Record<string, unknown>).gtag = gtag
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).gtag
    consoleLog.mockRestore()
    consoleError.mockRestore()
  })

  describe('log', () => {
    it('sends an event to gtag with a formatted label', () => {
      Logger.log('Player', 'click', 'next', 2025)

      expect(gtag).toHaveBeenCalledWith('event', 'click', {
        event_category: 'Player',
        event_label: '[Player, click] 2025, next',
      })
    })

    it('omits year and label when not provided', () => {
      Logger.log('Player', 'click')

      expect(gtag).toHaveBeenCalledWith('event', 'click', {
        event_category: 'Player',
        event_label: '[Player, click] ',
      })
    })

    it('also logs to the console', () => {
      Logger.log('Player', 'click', 'play')

      expect(consoleLog).toHaveBeenCalledWith('event', 'click', {
        event_category: 'Player',
        event_label: '[Player, click] play',
      })
    })

    it('does not throw when gtag is unavailable', () => {
      delete (window as unknown as Record<string, unknown>).gtag

      expect(() => Logger.log('Player', 'click', 'play', 2025)).not.toThrow()
    })
  })

  describe('error', () => {
    it('logs the formatted message to console.error', () => {
      Logger.error('Loader', 'load-year-error', 'Failed to load', 2024)

      expect(consoleError).toHaveBeenCalledWith(
        '[Loader, load-year-error] Failed to load (year: 2024)'
      )
    })

    it('omits the year suffix when no year is given', () => {
      Logger.error('Loader', 'load-all-error', 'Failed to load all')

      expect(consoleError).toHaveBeenCalledWith(
        '[Loader, load-all-error] Failed to load all'
      )
    })

    it('sends an "error" event to gtag', () => {
      Logger.error('Loader', 'load-year-error', 'Failed', 2024)

      expect(gtag).toHaveBeenCalledWith('event', 'error', {
        event_category: 'Loader',
        event_label: '[Loader, load-year-error] Failed (year: 2024)',
      })
    })

    it('adds a Sentry breadcrumb with context', () => {
      Logger.error('Loader', 'load-year-error', 'Failed', 2024)

      expect(Sentry.addBreadcrumb).toHaveBeenCalledWith({
        category: 'Loader',
        message: 'Failed',
        level: 'error',
        data: { action: 'load-year-error', year: 2024 },
      })
    })

    it('does not throw when gtag is unavailable', () => {
      delete (window as unknown as Record<string, unknown>).gtag

      expect(() => Logger.error('Loader', 'x', 'y')).not.toThrow()
      expect(Sentry.addBreadcrumb).toHaveBeenCalled()
    })
  })
})
