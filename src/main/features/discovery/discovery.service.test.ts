import { describe, expect, it, vi } from 'vitest'

import { DiscoveryService } from './discovery.service'

const sample = {
  collectionId: 123456,
  collectionName: '科技早知道',
  artistName: '声动活泼',
  artworkUrl600: 'https://example.com/cover600.jpg',
  feedUrl: 'https://example.com/feed.xml',
  trackCount: 42,
  primaryGenreName: 'Technology'
}

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  } as Response
}

function asFetch(fn: (...args: Parameters<typeof fetch>) => Promise<Response>): typeof fetch {
  return fn as unknown as typeof fetch
}

describe('DiscoveryService', () => {
  it('flags locally subscribed shows using normalized feed URLs', async () => {
    const service = new DiscoveryService({
      fetchFn: asFetch(async () => jsonResponse({ results: [sample] })),
      listSubscribedFeedUrls: () => ['HTTPS://Example.com/Feed.xml/']
    })

    const result = await service.search('科技', 10)

    expect(result.items).toHaveLength(1)
    expect(result.items[0]?.subscribed).toBe(true)
  })

  it('serves a repeated query from cache and keeps subscribed state fresh', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ results: [sample] }))
    let subscribed: string[] = []
    const service = new DiscoveryService({
      fetchFn: asFetch(fetchFn),
      listSubscribedFeedUrls: () => subscribed
    })

    const first = await service.search('Tech', 10, 'CN')
    expect(first.items[0]?.subscribed).toBe(false)

    subscribed = ['https://example.com/feed.xml']
    const second = await service.search('tech', 10, 'CN')

    expect(second.items[0]?.subscribed).toBe(true)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('refetches once the cache entry expires', async () => {
    let now = 1_000
    const fetchFn = vi.fn(async () => jsonResponse({ results: [sample] }))
    const service = new DiscoveryService({
      fetchFn: asFetch(fetchFn),
      now: () => now,
      cacheTtlMs: 500
    })

    await service.search('Tech', 10, 'CN')
    now = 1_600
    await service.search('Tech', 10, 'CN')

    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('keys the cache by country and limit', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ results: [sample] }))
    const service = new DiscoveryService({ fetchFn: asFetch(fetchFn) })

    await service.search('Tech', 10, 'CN')
    await service.search('Tech', 10, 'US')
    await service.search('Tech', 25, 'CN')

    expect(fetchFn).toHaveBeenCalledTimes(3)
  })

  it('trims the query and normalizes the country before searching', async () => {
    let requested: URL | null = null
    const service = new DiscoveryService({
      fetchFn: asFetch(async (input) => {
        requested = new URL(String(input))
        return jsonResponse({ results: [] })
      })
    })

    const result = await service.search('  Tech  ', 10, 'us')

    expect(result.query).toBe('Tech')
    expect((requested as unknown as URL).searchParams.get('term')).toBe('Tech')
    expect((requested as unknown as URL).searchParams.get('country')).toBe('US')
  })

  it('caps the cache by evicting the oldest entry', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ results: [] }))
    const service = new DiscoveryService({ fetchFn: asFetch(fetchFn) })

    for (let index = 0; index < 55; index += 1) {
      await service.search(`q${index}`, 1, 'CN')
    }
    await service.search('q0', 1, 'CN')

    // q0 was evicted, so the repeat must hit the network again.
    expect(fetchFn).toHaveBeenCalledTimes(56)
  })
})
