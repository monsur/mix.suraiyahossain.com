import { describe, it, expect, beforeEach, vi } from 'vitest'
import * as Sentry from '@sentry/react'
import Loader from './Loader'
import Globals from './Globals'
import Logger from './Logger'
import { mockMixData } from './test/mocks/trackData'

vi.mock('@sentry/react', () => ({
  captureException: vi.fn(),
  addBreadcrumb: vi.fn(),
}))

vi.mock('./Logger', () => ({
  default: { log: vi.fn(), error: vi.fn() },
}))

const okResponse = (year: number) => ({
  ok: true,
  json: () => Promise.resolve({ ...mockMixData, year }),
})

describe('Loader error handling', () => {
  let loader: Loader

  beforeEach(() => {
    vi.clearAllMocks()
    loader = new Loader()
  })

  describe('loadYear', () => {
    it('rejects with a descriptive error when the response is not ok', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      })

      await expect(loader.loadYear(2025)).rejects.toThrow(
        'Failed to load tracks for year 2025'
      )
    })

    it('preserves the underlying cause on the thrown error', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Server Error',
      })

      const error = await Promise.resolve(loader.loadYear(2025)).catch((e: unknown) => e)

      expect((error as Error).cause).toBeInstanceOf(Error)
      expect(((error as Error).cause as Error).message).toContain('500')
    })

    it('rejects when the network request itself fails', async () => {
      global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))

      await expect(loader.loadYear(2024)).rejects.toThrow(
        'Failed to load tracks for year 2024'
      )
    })

    it('rejects when the response body is not valid JSON', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      })

      await expect(loader.loadYear(2025)).rejects.toThrow(
        'Failed to load tracks for year 2025'
      )
    })

    it('reports failures to Logger and Sentry with year context', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('offline'))

      await Promise.resolve(loader.loadYear(2023)).catch(() => {})

      expect(Logger.error).toHaveBeenCalledWith(
        'Loader',
        'load-year-error',
        'Failed to load tracks for year 2023',
        2023
      )
      expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: { component: 'Loader', errorType: 'data-loading' },
          extra: expect.objectContaining({ year: 2023 }),
        })
      )
    })

    it('does not cache a failed load, so a retry can succeed', async () => {
      global.fetch = vi
        .fn()
        .mockRejectedValueOnce(new Error('flaky'))
        .mockResolvedValueOnce(okResponse(2025))

      await expect(loader.loadYear(2025)).rejects.toThrow()
      const tracks = await loader.loadYear(2025)

      expect(tracks.length).toBeGreaterThan(0)
    })
  })

  describe('loadAll', () => {
    it('rejects if any single year fails to load', async () => {
      global.fetch = vi.fn().mockImplementation((url: string) =>
        url.includes('/2010/')
          ? Promise.resolve({ ok: false, status: 404, statusText: 'Not Found' })
          : Promise.resolve(okResponse(2025))
      )

      await expect(loader.loadAll(false)).rejects.toThrow(
        'Failed to load tracks for year 2010'
      )
    })

    it('reports the failure to Sentry with the year range and shuffle flag', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('offline'))

      await loader.loadAll(true).catch(() => {})

      expect(Sentry.captureException).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          tags: { component: 'Loader', errorType: 'data-loading-all' },
          extra: {
            yearRange: `${Globals.MIN_YEAR}-${Globals.MAX_YEAR}`,
            shuffle: true,
          },
        })
      )
      expect(Logger.error).toHaveBeenCalledWith(
        'Loader',
        'load-all-error',
        'Failed to load all tracks',
        0
      )
    })
  })

  describe('shuffleArray', () => {
    it('shuffles in place and returns the same array instance', () => {
      const arr = [1, 2, 3, 4, 5, 6, 7, 8]

      const result = Loader.shuffleArray(arr)

      expect(result).toBe(arr)
    })

    it('uses Math.random to pick swap positions', () => {
      const random = vi.spyOn(Math, 'random').mockReturnValue(0)

      // With random always 0, every element is swapped with index 0.
      const result = Loader.shuffleArray(['a', 'b', 'c'])

      expect(random).toHaveBeenCalledTimes(3)
      expect([...result].sort()).toEqual(['a', 'b', 'c'])
      random.mockRestore()
    })
  })
})
