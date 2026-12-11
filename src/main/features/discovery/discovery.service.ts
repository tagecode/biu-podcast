import type { DiscoverSearchResult, DiscoveredPodcast } from '@shared/ipc-contract'

import { normalizeFeedUrl } from '../subscription/subscription.repository'
import { searchItunesPodcasts, type DirectoryPodcast } from './itunes'

const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000
const MAX_CACHE_ENTRIES = 50

interface CacheEntry {
  expiresAt: number
  items: DirectoryPodcast[]
}

export interface DiscoveryServiceDeps {
  /** Injectable for unit tests. */
  fetchFn?: typeof fetch
  now?: () => number
  cacheTtlMs?: number
  /** Returns the locally subscribed feed URLs; used to flag search results. */
  listSubscribedFeedUrls?: () => string[]
}

/**
 * Podcast directory search with a short-lived in-memory cache to stay well
 * below Apple's rate limit while the user is typing.
 */
export class DiscoveryService {
  private readonly fetchFn?: typeof fetch
  private readonly now: () => number
  private readonly cacheTtlMs: number
  private readonly listSubscribedFeedUrls: () => string[]
  private readonly cache = new Map<string, CacheEntry>()

  constructor(deps: DiscoveryServiceDeps = {}) {
    this.fetchFn = deps.fetchFn
    this.now = deps.now ?? (() => Date.now())
    this.cacheTtlMs = deps.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS
    this.listSubscribedFeedUrls = deps.listSubscribedFeedUrls ?? (() => [])
  }

  async search(query: string, limit: number, country = 'CN'): Promise<DiscoverSearchResult> {
    const normalizedQuery = query.trim()
    const normalizedCountry = country.trim().toUpperCase()
    const cacheKey = `${normalizedCountry}:${limit}:${normalizedQuery.toLowerCase()}`
    const now = this.now()
    const cached = this.cache.get(cacheKey)

    let items: DirectoryPodcast[]
    if (cached && cached.expiresAt > now) {
      items = cached.items
    } else {
      items = await searchItunesPodcasts({
        query: normalizedQuery,
        limit,
        country: normalizedCountry,
        fetchFn: this.fetchFn
      })
      this.cache.set(cacheKey, {
        expiresAt: now + this.cacheTtlMs,
        items
      })
      this.prune(now)
    }

    const subscribed = new Set(this.listSubscribedFeedUrls().map(normalizeFeedUrl))
    return {
      query: normalizedQuery,
      items: items.map((item): DiscoveredPodcast => ({
        ...item,
        subscribed: subscribed.has(normalizeFeedUrl(item.feedUrl))
      }))
    }
  }

  private prune(now: number): void {
    for (const [key, entry] of this.cache) {
      if (entry.expiresAt <= now) this.cache.delete(key)
    }
    while (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value
      if (oldest === undefined) break
      this.cache.delete(oldest)
    }
  }
}
