import { and, count, desc, eq, isNull, or, sql } from 'drizzle-orm'
import { ulid } from 'ulid'

import type { AppDatabase } from '../../infra/db/client'
import { episodes, podcasts } from '../../infra/db/schema'
import type { EpisodeListPage } from '@shared/episode-list'
import type { Episode, EpisodeSearchHit, ParsedFeedEpisode } from '@shared/types'

const SEARCH_LIMIT_MAX = 50

function escapeLike(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

const INSERT_CHUNK_SIZE = 200
const DESCRIPTION_MAX_CHARS = 4000

function truncateDescription(html: string | null): string | null {
  if (!html) return null
  if (html.length <= DESCRIPTION_MAX_CHARS) return html
  return `${html.slice(0, DESCRIPTION_MAX_CHARS)}…`
}

function episodeKey(guid: string | null | undefined, audioUrl: string): string {
  return guid ? `g:${guid}` : `a:${audioUrl}`
}

export class EpisodeRepository {
  constructor(private readonly db: AppDatabase) {}

  insertMany(podcastId: string, items: ParsedFeedEpisode[]): number {
    return this.insertManyWithIds(podcastId, items).length
  }

  /** Insert new episodes and return the ids created by this call. */
  insertManyWithIds(podcastId: string, items: ParsedFeedEpisode[]): string[] {
    if (items.length === 0) return []

    const existing = this.db
      .select({
        id: episodes.id,
        guid: episodes.guid,
        audioUrl: episodes.audioUrl,
        link: episodes.link,
        chaptersUrl: episodes.chaptersUrl
      })
      .from(episodes)
      .where(eq(episodes.podcastId, podcastId))
      .all()

    const known = new Map(existing.map((row) => [episodeKey(row.guid, row.audioUrl), row]))

    const rows: Array<{
      id: string
      podcastId: string
      guid: string | null
      title: string
      descriptionHtml: string | null
      publishedAt: number
      audioUrl: string
      durationSec: number | null
      fileSizeBytes: number | null
      isPlayed: boolean
      playbackPositionSec: number
      isDownloaded: boolean
      chaptersUrl: string | null
      link: string | null
    }> = []
    const backfills: Array<{ id: string; link?: string; chaptersUrl?: string }> = []
    for (const item of items) {
      const key = episodeKey(item.guid, item.audioUrl)
      const existingRow = known.get(key)
      if (existingRow) {
        const patch: { link?: string; chaptersUrl?: string } = {}
        if (!existingRow.link && item.link) patch.link = item.link
        if (!existingRow.chaptersUrl && item.chaptersUrl) patch.chaptersUrl = item.chaptersUrl
        if (patch.link || patch.chaptersUrl) {
          backfills.push({ id: existingRow.id, ...patch })
        }
        continue
      }
      known.set(key, {
        id: '',
        guid: item.guid,
        audioUrl: item.audioUrl,
        link: item.link ?? null,
        chaptersUrl: item.chaptersUrl ?? null
      })
      rows.push({
        id: ulid(),
        podcastId,
        guid: item.guid,
        title: item.title,
        descriptionHtml: truncateDescription(item.descriptionHtml),
        publishedAt: item.publishedAt,
        audioUrl: item.audioUrl,
        durationSec: item.durationSec,
        fileSizeBytes: item.fileSizeBytes,
        isPlayed: false,
        playbackPositionSec: 0,
        isDownloaded: false,
        chaptersUrl: item.chaptersUrl ?? null,
        link: item.link ?? null
      })
    }

    if (rows.length === 0 && backfills.length === 0) return []

    this.db.transaction((tx) => {
      for (let i = 0; i < rows.length; i += INSERT_CHUNK_SIZE) {
        const chunk = rows.slice(i, i + INSERT_CHUNK_SIZE)
        for (const row of chunk) {
          tx.insert(episodes).values(row).run()
        }
      }
      for (const row of backfills) {
        tx.update(episodes)
          .set({
            ...(row.link ? { link: row.link } : {}),
            ...(row.chaptersUrl ? { chaptersUrl: row.chaptersUrl } : {})
          })
          .where(eq(episodes.id, row.id))
          .run()
      }
    })

    return rows.map((row) => row.id)
  }

  listByPodcastPage(podcastId: string, offset = 0, limit = 50): EpisodeListPage {
    const safeLimit = Math.min(Math.max(limit, 1), 100)
    const safeOffset = Math.max(offset, 0)

    const totalRow = this.db
      .select({ value: count() })
      .from(episodes)
      .where(eq(episodes.podcastId, podcastId))
      .get()

    const unreadRow = this.db
      .select({ value: count() })
      .from(episodes)
      .where(and(eq(episodes.podcastId, podcastId), eq(episodes.isPlayed, false)))
      .get()

    const total = Number(totalRow?.value ?? 0)
    const unreadCount = Number(unreadRow?.value ?? 0)

    const rows = this.db
      .select({
        id: episodes.id,
        podcastId: episodes.podcastId,
        guid: episodes.guid,
        title: episodes.title,
        publishedAt: episodes.publishedAt,
        audioUrl: episodes.audioUrl,
        durationSec: episodes.durationSec,
        fileSizeBytes: episodes.fileSizeBytes,
        isPlayed: episodes.isPlayed,
        playbackPositionSec: episodes.playbackPositionSec,
        isDownloaded: episodes.isDownloaded,
        localFilePath: episodes.localFilePath,
        downloadStatus: episodes.downloadStatus,
        downloadedAt: episodes.downloadedAt,
        chaptersUrl: episodes.chaptersUrl,
        link: episodes.link
      })
      .from(episodes)
      .where(eq(episodes.podcastId, podcastId))
      .orderBy(desc(episodes.publishedAt), desc(episodes.id))
      .limit(safeLimit)
      .offset(safeOffset)
      .all()

    const items: Episode[] = rows.map((row) => ({
      id: row.id,
      podcastId: row.podcastId,
      title: row.title,
      descriptionHtml: null,
      publishedAt: row.publishedAt,
      audioUrl: row.audioUrl,
      durationSec: row.durationSec,
      fileSizeBytes: row.fileSizeBytes,
      isPlayed: row.isPlayed,
      playbackPositionSec: row.playbackPositionSec,
      isDownloaded: row.isDownloaded,
      localFilePath: row.localFilePath,
      downloadStatus: row.downloadStatus as Episode['downloadStatus'],
      downloadedAt: row.downloadedAt,
      guid: row.guid,
      chaptersUrl: row.chaptersUrl,
      link: row.link
    }))

    return {
      items,
      total,
      unreadCount,
      offset: safeOffset,
      limit: safeLimit,
      hasMore: safeOffset + items.length < total
    }
  }

  markAllPlayed(podcastId: string): number {
    const result = this.db
      .update(episodes)
      .set({ isPlayed: true })
      .where(and(eq(episodes.podcastId, podcastId), eq(episodes.isPlayed, false)))
      .run()
    return result.changes
  }

  /** Mark a single episode as played (idempotent: only if currently unplayed). */
  markPlayed(episodeId: string): boolean {
    const result = this.db
      .update(episodes)
      .set({ isPlayed: true })
      .where(and(eq(episodes.id, episodeId), eq(episodes.isPlayed, false)))
      .run()
    return result.changes > 0
  }

  countUnread(podcastId: string): number {
    const row = this.db
      .select({ value: count() })
      .from(episodes)
      .where(and(eq(episodes.podcastId, podcastId), eq(episodes.isPlayed, false)))
      .get()
    return Number(row?.value ?? 0)
  }

  countPlayed(podcastId: string): number {
    const row = this.db
      .select({ value: count() })
      .from(episodes)
      .where(and(eq(episodes.podcastId, podcastId), eq(episodes.isPlayed, true)))
      .get()
    return Number(row?.value ?? 0)
  }

  countByPodcast(podcastId: string): number {
    const row = this.db
      .select({ value: count() })
      .from(episodes)
      .where(eq(episodes.podcastId, podcastId))
      .get()
    return Number(row?.value ?? 0)
  }

  updateProgress(episodeId: string, positionSec: number): void {
    this.db
      .update(episodes)
      .set({ playbackPositionSec: positionSec })
      .where(eq(episodes.id, episodeId))
      .run()
  }

  findById(episodeId: string): Episode | null {
    const row = this.db.select().from(episodes).where(eq(episodes.id, episodeId)).get()
    return row ? this.toEpisode(row) : null
  }

  findLatest(podcastId: string): Episode | null {
    const row = this.db
      .select()
      .from(episodes)
      .where(eq(episodes.podcastId, podcastId))
      .orderBy(desc(episodes.publishedAt), desc(episodes.id))
      .limit(1)
      .get()
    return row ? this.toEpisode(row) : null
  }

  /** Newest-first ordering: previous = newer, next = older. */
  findAdjacent(episodeId: string): { previous: Episode | null; next: Episode | null } {
    const current = this.findById(episodeId)
    if (!current) return { previous: null, next: null }

    const ordered = this.db
      .select()
      .from(episodes)
      .where(eq(episodes.podcastId, current.podcastId))
      .orderBy(desc(episodes.publishedAt), desc(episodes.id))
      .all()
      .map((row) => this.toEpisode(row))

    const index = ordered.findIndex((item) => item.id === episodeId)
    if (index < 0) return { previous: null, next: null }
    return {
      previous: index > 0 ? ordered[index - 1] : null,
      next: index < ordered.length - 1 ? ordered[index + 1] : null
    }
  }

  markDownloaded(episodeId: string, localFilePath: string): void {
    this.db
      .update(episodes)
      .set({
        isDownloaded: true,
        localFilePath,
        downloadStatus: 'completed',
        downloadedAt: Date.now()
      })
      .where(eq(episodes.id, episodeId))
      .run()
  }

  setDownloadStatus(episodeId: string, status: Episode['downloadStatus']): void {
    this.db.update(episodes).set({ downloadStatus: status }).where(eq(episodes.id, episodeId)).run()
  }

  clearDownload(episodeId: string): void {
    this.db
      .update(episodes)
      .set({
        isDownloaded: false,
        localFilePath: null,
        downloadStatus: null,
        downloadedAt: null
      })
      .where(eq(episodes.id, episodeId))
      .run()
  }

  search(
    query: string,
    options: { downloadedOnly?: boolean; limit?: number } = {}
  ): EpisodeSearchHit[] {
    const keyword = query.trim()
    if (!keyword) return []

    const safeLimit = Math.min(Math.max(options.limit ?? SEARCH_LIMIT_MAX, 1), SEARCH_LIMIT_MAX)
    const pattern = `%${escapeLike(keyword)}%`
    const matchTitle = sql`${episodes.title} LIKE ${pattern} ESCAPE ${'\\'}`
    const matchDescription = sql`${episodes.descriptionHtml} LIKE ${pattern} ESCAPE ${'\\'}`

    const rows = this.db
      .select({
        episode: episodes,
        podcastTitle: podcasts.title
      })
      .from(episodes)
      .innerJoin(podcasts, eq(episodes.podcastId, podcasts.id))
      .where(
        and(
          isNull(podcasts.unsubscribedAt),
          or(matchTitle, matchDescription),
          options.downloadedOnly ? eq(episodes.isDownloaded, true) : undefined
        )
      )
      .orderBy(desc(episodes.publishedAt), desc(episodes.id))
      .limit(safeLimit)
      .all()

    return rows.map((row) => ({
      episode: { ...this.toEpisode(row.episode), descriptionHtml: null },
      podcastTitle: row.podcastTitle
    }))
  }

  listLocalFilePaths(podcastId: string): string[] {
    return this.db
      .select({ localFilePath: episodes.localFilePath })
      .from(episodes)
      .where(eq(episodes.podcastId, podcastId))
      .all()
      .map((row) => row.localFilePath)
      .filter((path): path is string => Boolean(path))
  }

  private toEpisode(row: typeof episodes.$inferSelect): Episode {
    return {
      id: row.id,
      podcastId: row.podcastId,
      title: row.title,
      descriptionHtml: row.descriptionHtml,
      publishedAt: row.publishedAt,
      audioUrl: row.audioUrl,
      durationSec: row.durationSec,
      fileSizeBytes: row.fileSizeBytes,
      isPlayed: row.isPlayed,
      playbackPositionSec: row.playbackPositionSec,
      isDownloaded: row.isDownloaded,
      localFilePath: row.localFilePath,
      downloadStatus: row.downloadStatus as Episode['downloadStatus'],
      downloadedAt: row.downloadedAt,
      guid: row.guid,
      chaptersUrl: row.chaptersUrl,
      link: row.link
    }
  }
}
