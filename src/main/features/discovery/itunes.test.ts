import { describe, expect, it, vi } from 'vitest'

import { parseItunesSearchResponse, searchItunesPodcasts } from './itunes'

const sample = {
  collectionId: 123456,
  collectionName: '科技早知道',
  artistName: '声动活泼',
  artworkUrl600: 'https://example.com/cover600.jpg',
  artworkUrl100: 'https://example.com/cover100.jpg',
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

describe('parseItunesSearchResponse', () => {
  it('maps iTunes fields and falls back to artworkUrl100', () => {
    const items = parseItunesSearchResponse({
      results: [{ ...sample, artworkUrl600: undefined }]
    })

    expect(items).toEqual([
      {
        appleId: 123456,
        title: '科技早知道',
        author: '声动活泼',
        coverUrl: 'https://example.com/cover100.jpg',
        feedUrl: 'https://example.com/feed.xml',
        episodeCount: 42,
        genre: 'Technology'
      }
    ])
  })

  it('drops invalid rows, unusable feed URLs and duplicates', () => {
    const items = parseItunesSearchResponse({
      results: [
        sample,
        { ...sample, collectionId: 999 },
        { ...sample, feedUrl: undefined },
        { ...sample, feedUrl: 'not a url' },
        { ...sample, collectionName: undefined, trackName: undefined },
        { ...sample, collectionId: undefined, trackId: undefined },
        null,
        'nope'
      ]
    })

    expect(items).toHaveLength(1)
  })

  it('clamps negative episode counts and accepts trackId as fallback id', () => {
    const items = parseItunesSearchResponse({
      results: [
        {
          ...sample,
          collectionId: undefined,
          trackId: 77,
          trackCount: -3
        }
      ]
    })

    expect(items[0]).toMatchObject({ appleId: 77, episodeCount: 0 })
  })

  it('throws a DISCOVERY_ERROR for a malformed envelope', () => {
    expect(() => parseItunesSearchResponse({})).toThrowError(
      expect.objectContaining({ code: 'DISCOVERY_ERROR' })
    )
    expect(() => parseItunesSearchResponse(null)).toThrowError(
      expect.objectContaining({ code: 'DISCOVERY_ERROR' })
    )
  })

  it('returns an empty list when the directory has no matches', () => {
    expect(parseItunesSearchResponse({ resultCount: 0, results: [] })).toEqual([])
  })
})

describe('searchItunesPodcasts', () => {
  it('builds a fixed-host, URL-encoded search request', async () => {
    let requested: URL | null = null
    const fetchFn = asFetch(async (input) => {
      requested = new URL(String(input))
      return jsonResponse({ resultCount: 1, results: [sample] })
    })

    const items = await searchItunesPodcasts({
      query: '  科技 & 商业  ',
      limit: 10,
      country: 'cn',
      fetchFn
    })

    expect(items).toHaveLength(1)
    expect(requested).not.toBeNull()
    const url = requested as unknown as URL
    expect(url.origin).toBe('https://itunes.apple.com')
    expect(url.pathname).toBe('/search')
    expect(url.searchParams.get('media')).toBe('podcast')
    expect(url.searchParams.get('entity')).toBe('podcast')
    expect(url.searchParams.get('term')).toBe('科技 & 商业')
    expect(url.searchParams.get('limit')).toBe('10')
    expect(url.searchParams.get('country')).toBe('CN')
  })

  it('clamps the limit to the API maximum', async () => {
    let requested: URL | null = null
    const fetchFn = asFetch(async (input) => {
      requested = new URL(String(input))
      return jsonResponse({ results: [] })
    })

    await searchItunesPodcasts({ query: 'x', limit: 999, country: 'US', fetchFn })

    expect((requested as unknown as URL).searchParams.get('limit')).toBe('50')
  })

  it('maps HTTP failures to DISCOVERY_ERROR', async () => {
    const fetchFn = asFetch(async () => jsonResponse({}, 500))

    await expect(
      searchItunesPodcasts({ query: 'x', limit: 10, country: 'CN', fetchFn })
    ).rejects.toMatchObject({ code: 'DISCOVERY_ERROR' })
  })

  it('maps invalid JSON to DISCOVERY_ERROR', async () => {
    const fetchFn = asFetch(async () => {
      return {
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('bad json')
        }
      } as unknown as Response
    })

    await expect(
      searchItunesPodcasts({ query: 'x', limit: 10, country: 'CN', fetchFn })
    ).rejects.toMatchObject({ code: 'DISCOVERY_ERROR' })
  })

  it('maps network failures to NETWORK_ERROR', async () => {
    const fetchFn = asFetch(async () => {
      throw new TypeError('fetch failed')
    })

    await expect(
      searchItunesPodcasts({ query: 'x', limit: 10, country: 'CN', fetchFn })
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
  })

  it('maps an aborted request to TIMEOUT', async () => {
    const fetchFn = asFetch(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
    )

    await expect(
      searchItunesPodcasts({ query: 'x', limit: 10, country: 'CN', fetchFn, timeoutMs: 5 })
    ).rejects.toMatchObject({ code: 'TIMEOUT' })
  })

  it('passes the injected fetch implementation through', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ results: [sample] }))

    await searchItunesPodcasts({
      query: 'x',
      limit: 1,
      country: 'CN',
      fetchFn: fetchFn as unknown as typeof fetch
    })

    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
})
