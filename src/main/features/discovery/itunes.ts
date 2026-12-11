import { AppError } from '@shared/errors'
import type { DiscoveredPodcast } from '@shared/ipc-contract'

/** Discovery result before the local subscription flag is applied. */
export type DirectoryPodcast = Omit<DiscoveredPodcast, 'subscribed'>

const ITUNES_SEARCH_URL = 'https://itunes.apple.com/search'
const DEFAULT_TIMEOUT_MS = 8_000
export const MAX_SEARCH_RESULTS = 50

interface ItunesPodcastResult {
  collectionId?: unknown
  trackId?: unknown
  collectionName?: unknown
  trackName?: unknown
  artistName?: unknown
  artworkUrl600?: unknown
  artworkUrl100?: unknown
  feedUrl?: unknown
  trackCount?: unknown
  primaryGenreName?: unknown
}

function asString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return value
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Map one iTunes result into the app's shape, returning null for unusable rows. */
export function mapItunesResult(raw: unknown): DirectoryPodcast | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as ItunesPodcastResult

  const feedUrl = asString(item.feedUrl)
  if (!feedUrl || !isHttpUrl(feedUrl)) return null

  const title = asString(item.collectionName) ?? asString(item.trackName)
  const appleId = asFiniteNumber(item.collectionId) ?? asFiniteNumber(item.trackId)
  if (!title || appleId === null) return null

  const trackCount = asFiniteNumber(item.trackCount)

  return {
    appleId: Math.trunc(appleId),
    title,
    author: asString(item.artistName),
    coverUrl: asString(item.artworkUrl600) ?? asString(item.artworkUrl100),
    feedUrl,
    episodeCount: trackCount === null ? null : Math.max(0, Math.trunc(trackCount)),
    genre: asString(item.primaryGenreName)
  }
}

/** Parse the iTunes response envelope, dropping invalid/duplicate feed URLs. */
export function parseItunesSearchResponse(payload: unknown): DirectoryPodcast[] {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !Array.isArray((payload as { results?: unknown }).results)
  ) {
    throw new AppError('DISCOVERY_ERROR', '播客搜索服务返回了无效数据，请稍后重试')
  }

  const seen = new Set<string>()
  const items: DirectoryPodcast[] = []
  for (const raw of (payload as { results: unknown[] }).results) {
    const item = mapItunesResult(raw)
    if (!item) continue
    if (seen.has(item.feedUrl)) continue
    seen.add(item.feedUrl)
    items.push(item)
  }
  return items
}

export interface SearchItunesOptions {
  query: string
  limit: number
  country: string
  /** Injectable for unit tests. */
  fetchFn?: typeof fetch
  timeoutMs?: number
}

/**
 * Search the iTunes podcast directory. No API key or account is required.
 * Only the fixed Apple host is contacted (the query is URL-encoded), so this
 * cannot be used as an SSRF primitive.
 */
export async function searchItunesPodcasts(
  options: SearchItunesOptions
): Promise<DirectoryPodcast[]> {
  const fetchFn = options.fetchFn ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const limit = Math.min(Math.max(Math.trunc(options.limit), 1), MAX_SEARCH_RESULTS)
  const country = options.country.trim().toUpperCase()

  const url = new URL(ITUNES_SEARCH_URL)
  url.searchParams.set('media', 'podcast')
  url.searchParams.set('entity', 'podcast')
  url.searchParams.set('term', options.query.trim())
  url.searchParams.set('limit', String(limit))
  url.searchParams.set('country', country)

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetchFn(url.toString(), {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'BiuPodcast/1.0 (+https://github.com/tagecode/biu-podcast)'
      }
    })

    if (!response.ok) {
      throw new AppError(
        'DISCOVERY_ERROR',
        `播客搜索服务暂时不可用（HTTP ${response.status}），请稍后重试`
      )
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new AppError('DISCOVERY_ERROR', '播客搜索服务返回了无效数据，请稍后重试')
    }

    return parseItunesSearchResponse(payload).slice(0, limit)
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('TIMEOUT', '搜索超时，请检查网络连接后重试')
    }
    if (
      error instanceof Error &&
      /fetch failed|ENOTFOUND|ECONNREFUSED|network|socket/i.test(error.message)
    ) {
      throw new AppError('NETWORK_ERROR', '当前无网络或连接失败，请稍后重试')
    }
    throw new AppError('DISCOVERY_ERROR', '播客搜索服务暂时不可用，请稍后重试')
  } finally {
    clearTimeout(timeout)
  }
}
