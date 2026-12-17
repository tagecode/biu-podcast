import { createWriteStream } from 'fs'
import { existsSync } from 'fs'
import { mkdir, rename, rm, stat } from 'fs/promises'
import { join } from 'path'
import { pipeline } from 'stream/promises'
import { Readable } from 'stream'
import { app, net } from 'electron'

import { EpisodeRepository } from '../episode/episode.repository'
import { getDb, type AppDatabase } from '../../infra/db/client'
import { showNotification } from '../../infra/notification'
import { t } from '../../infra/i18n'
import { settingsStore, SettingsStore } from '../../infra/settings/store'
import { logError } from '../../infra/logger'
import { AppError } from '@shared/errors'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { AutoDownloadPolicy, DownloadTask, Episode } from '@shared/types'
import { broadcast } from '../../ipc/register'

import { DownloadQueue, type QueueTask, type DownloadRunner } from './download-queue'
import { DownloadRepository } from './download.repository'
import { assertDownloadComplete } from './integrity'
import { StorageService } from '../storage/storage.service'
import { SubscriptionRepository } from '../subscription/subscription.repository'

export interface DownloadServiceDeps {
  db?: AppDatabase
  settings?: SettingsStore
  runner?: DownloadRunner
  storage?: StorageService
  /** Injectable connectivity check for tests; defaults to Electron's net.isOnline(). */
  isOnline?: () => boolean
}

export function autoDownloadLimit(policy: AutoDownloadPolicy): number {
  if (policy === 'latest-1') return 1
  if (policy === 'latest-3') return 3
  if (policy === 'latest-5') return 5
  return 0
}

export function getDownloadDir(settings: SettingsStore): string {
  const configured = settings.getAll().downloadPath
  if (configured) return configured
  return join(app.getPath('userData'), 'downloads')
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.round(bytes / 1024)} KB`
}

export async function downloadToFile(
  task: QueueTask,
  signal: AbortSignal,
  onProgress: (progressBytes: number, totalBytes: number | null) => void,
  episodeRepo: EpisodeRepository,
  settings: SettingsStore
): Promise<{ localFilePath: string; totalBytes: number | null }> {
  const episode = episodeRepo.findById(task.episodeId)
  if (!episode) throw new AppError('NOT_FOUND', '集数不存在')

  const dir = join(getDownloadDir(settings), episode.podcastId)
  await mkdir(dir, { recursive: true })
  const finalPath = join(dir, `${episode.id}.mp3`)
  const partPath = `${finalPath}.part`

  const headers: Record<string, string> = {
    'User-Agent': 'BiuPodcast/1.0'
  }
  let startAt = task.progressBytes
  if (startAt > 0) {
    headers.Range = `bytes=${startAt}-`
  }

  const response = await fetch(episode.audioUrl, { signal, headers })
  if (!response.ok && response.status !== 206) {
    throw new AppError('NETWORK_ERROR', `下载失败（HTTP ${response.status}）`)
  }

  const isPartial = response.status === 206
  if (startAt > 0 && !isPartial) {
    await rm(partPath, { force: true })
    startAt = 0
  }

  const contentLength = response.headers.get('content-length')
  const chunkSize = contentLength ? Number.parseInt(contentLength, 10) : null
  const totalBytes = isPartial && chunkSize !== null ? startAt + chunkSize : chunkSize

  if (!response.body) {
    throw new AppError('NETWORK_ERROR', '下载响应为空')
  }

  const nodeStream = Readable.fromWeb(response.body as import('stream/web').ReadableStream)
  const flags = startAt > 0 && isPartial ? 'a' : 'w'
  const fileStream = createWriteStream(partPath, { flags })

  let downloaded = startAt
  nodeStream.on('data', (chunk: Buffer) => {
    downloaded += chunk.length
    onProgress(downloaded, totalBytes)
  })

  await pipeline(nodeStream, fileStream)

  if (totalBytes !== null && downloaded < totalBytes) {
    throw new AppError('DOWNLOAD_INCOMPLETE', '下载文件不完整，请重试')
  }

  await rename(partPath, finalPath)
  const fileStat = await stat(finalPath)
  const expected = totalBytes ?? episode.fileSizeBytes ?? task.totalBytes ?? null
  assertDownloadComplete(fileStat.size, expected)
  return { localFilePath: finalPath, totalBytes: fileStat.size }
}

export class DownloadService {
  private readonly db: AppDatabase
  private readonly settings: SettingsStore
  private readonly downloads: DownloadRepository
  private readonly episodes: EpisodeRepository
  private readonly subscriptions: SubscriptionRepository
  private readonly queue: DownloadQueue
  private readonly storage: StorageService
  private readonly isOnline: () => boolean
  private started = false
  /** When each task began actually downloading (taskId → timestamp). */
  private readonly downloadStartedAt = new Map<string, number>()

  constructor(deps: DownloadServiceDeps = {}) {
    this.db = deps.db ?? getDb()
    this.settings = deps.settings ?? settingsStore
    this.downloads = new DownloadRepository(this.db)
    this.episodes = new EpisodeRepository(this.db)
    this.subscriptions = new SubscriptionRepository(this.db)
    this.storage = deps.storage ?? new StorageService({ db: this.db, settings: this.settings })
    this.isOnline =
      deps.isOnline ??
      (() => {
        try {
          return net.isOnline()
        } catch {
          return true
        }
      })

    const defaultRunner: DownloadRunner = async (task, signal, onProgress) => {
      return downloadToFile(task, signal, onProgress, this.episodes, this.settings)
    }

    this.queue = new DownloadQueue(deps.runner ?? defaultRunner)
    this.queue.setConcurrency(this.settings.getAll().downloadConcurrency ?? 2)

    this.queue.onEvent((event) => {
      if (event.type === 'progress') {
        this.downloads.update(event.taskId, {
          progressBytes: event.progressBytes,
          totalBytes: event.totalBytes,
          status: event.status
        })
      } else if (event.status === 'downloading') {
        this.downloadStartedAt.set(event.taskId, Date.now())
        this.downloads.update(event.taskId, { status: 'downloading', retryCount: event.retryCount })
        this.episodes.setDownloadStatus(event.episodeId, 'downloading')
      } else if (event.status === 'queued' || event.status === 'paused') {
        this.downloads.update(event.taskId, {
          status: event.status,
          retryCount: event.retryCount
        })
        this.episodes.setDownloadStatus(event.episodeId, event.status)
      } else if (event.status === 'failed') {
        this.downloadStartedAt.delete(event.taskId)
        this.downloads.update(event.taskId, {
          status: 'failed',
          retryCount: event.retryCount
        })
        this.episodes.setDownloadStatus(event.episodeId, 'failed')
      } else if (event.status === 'completed') {
        this.downloads.update(event.taskId, {
          status: 'completed',
          progressBytes: event.progressBytes,
          totalBytes: event.totalBytes
        })
        if (event.localFilePath) {
          this.episodes.markDownloaded(event.episodeId, event.localFilePath)
        }
        // Notify on completion (respects the notifications setting). Skip the
        // notice for downloads that finished almost instantly (<2s) — those
        // are typically tiny/cached files and the "下载完成" popup right after
        // clicking feels like a false positive.
        const done = this.episodes.findById(event.episodeId)
        const startedAt = this.downloadStartedAt.get(event.taskId)
        this.downloadStartedAt.delete(event.taskId)
        const durationMs = startedAt ? Date.now() - startedAt : Infinity
        if (done && durationMs >= 2000) {
          showNotification(
            { title: t('notification.downloadDone'), body: done.title },
            this.settings.getAll().notificationsEnabled
          )
        }
      }

      broadcast(IPC_CHANNELS.download.progress, {
        taskId: event.taskId,
        episodeId: event.episodeId,
        status: event.status,
        progressBytes: event.progressBytes,
        totalBytes: event.totalBytes
      })

      // Refresh the episode list only on status transitions, not on every
      // progress tick — otherwise the detail page reloads in a loop while a
      // download streams (causing the download button to flicker).
      if (event.type !== 'progress') {
        const episode = this.episodes.findById(event.episodeId)
        if (episode) {
          broadcast(IPC_CHANNELS.episode.changed, { podcastId: episode.podcastId })
        }
      }
    })
  }

  start(): void {
    if (this.started) return
    this.started = true

    for (const interrupted of this.downloads.listInterrupted()) {
      this.downloads.update(interrupted.id, { status: 'queued' })
      this.queue.enqueue({
        id: interrupted.id,
        episodeId: interrupted.episodeId,
        status: 'queued',
        progressBytes: interrupted.progressBytes,
        totalBytes: interrupted.totalBytes,
        retryCount: interrupted.retryCount
      })
    }

    for (const queued of this.downloads.listActive().filter((t) => t.status === 'queued')) {
      if (!this.queue.getTask(queued.id)) {
        this.queue.enqueue({
          id: queued.id,
          episodeId: queued.episodeId,
          status: 'queued',
          progressBytes: queued.progressBytes,
          totalBytes: queued.totalBytes,
          retryCount: queued.retryCount
        })
      }
    }
  }

  async enqueue(episodeId: string): Promise<DownloadTask> {
    const space = await this.storage.checkFreeSpace()
    if (!space.enough) {
      throw new AppError(
        'DISK_FULL',
        `磁盘空间不足（剩余 ${formatBytes(space.freeBytes)}），请清理后重试`
      )
    }
    return this.enqueueCore(episodeId)
  }

  /** Synchronous enqueue without the disk-space gate (used internally after a check). */
  private enqueueCore(episodeId: string): DownloadTask {
    const episode = this.episodes.findById(episodeId)
    if (!episode) throw new AppError('NOT_FOUND', '集数不存在')
    if (episode.isDownloaded) {
      throw new AppError('ALREADY_DOWNLOADED', '该集数已下载')
    }

    const existing = this.downloads.findActiveByEpisode(episodeId)
    if (existing) return existing

    const task = this.downloads.insert(episodeId, 'queued')
    this.episodes.setDownloadStatus(episodeId, 'queued')
    this.queue.enqueue({
      id: task.id,
      episodeId,
      status: 'queued',
      progressBytes: 0,
      totalBytes: episode.fileSizeBytes,
      retryCount: 0
    })
    return { ...task, episodeTitle: episode.title }
  }

  /**
   * Batch-enqueue episode ids into the download queue. Skips episodes already
   * downloaded or already queued/active; per-episode failures don't block the
   * rest. Returns counts for the UI.
   */
  async enqueueMany(episodeIds: string[]): Promise<{ enqueued: number; skipped: number }> {
    let enqueued = 0
    let skipped = 0
    // One disk check for the whole batch (only relevant when enqueueing).
    const space = await this.storage.checkFreeSpace()
    if (!space.enough) {
      throw new AppError(
        'DISK_FULL',
        `磁盘空间不足（剩余 ${formatBytes(space.freeBytes)}），请清理后重试`
      )
    }
    for (const episodeId of episodeIds) {
      const episode = this.episodes.findById(episodeId)
      if (!episode || episode.isDownloaded) {
        skipped += 1
        continue
      }
      if (this.downloads.findActiveByEpisode(episodeId)) {
        skipped += 1
        continue
      }
      try {
        this.enqueueCore(episodeId)
        enqueued += 1
      } catch {
        skipped += 1
      }
    }
    return { enqueued, skipped }
  }

  /**
   * Auto-download policy for episodes inserted by a feed refresh. Only the
   * newly added ids are considered; the existing back-catalog is never
   * enqueued. Honors the per-podcast override, the global default, pause state,
   * offline state, played/downloaded/active tasks, and free-space checks.
   */
  async autoDownloadNewEpisodes(
    podcastId: string,
    episodeIds: string[]
  ): Promise<{ enqueued: number; skipped: number }> {
    if (episodeIds.length === 0) return { enqueued: 0, skipped: 0 }
    const podcast = this.subscriptions.findById(podcastId)
    if (!podcast || podcast.isPaused) return { enqueued: 0, skipped: episodeIds.length }

    const policy = podcast.autoDownloadPolicy ?? this.settings.getAll().autoDownloadPolicy
    const limit = autoDownloadLimit(policy)
    if (limit === 0 || !this.isOnline()) {
      return { enqueued: 0, skipped: episodeIds.length }
    }

    const candidates = episodeIds
      .map((episodeId) => this.episodes.findById(episodeId))
      .filter(
        (episode): episode is Episode =>
          episode !== null &&
          !episode.isPlayed &&
          !episode.isDownloaded &&
          episode.downloadStatus !== 'queued' &&
          episode.downloadStatus !== 'downloading' &&
          episode.downloadStatus !== 'paused'
      )
    candidates.sort((a, b) => b.publishedAt - a.publishedAt || b.id.localeCompare(a.id))
    const selected = candidates.slice(0, limit).map((episode) => episode.id)
    if (selected.length === 0) return { enqueued: 0, skipped: episodeIds.length }

    try {
      return await this.enqueueMany(selected)
    } catch (error) {
      logError(
        'download',
        `auto-download skipped for "${podcast.title}": ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return { enqueued: 0, skipped: episodeIds.length }
    }
  }

  setConcurrency(value: number): void {
    this.queue.setConcurrency(value)
  }

  list(): DownloadTask[] {
    return this.downloads.listActive()
  }

  /** Completed downloads, newest first (history), paginated. */
  listHistory(offset = 0, limit = 50): { items: DownloadTask[]; total: number } {
    return this.downloads.listCompletedPage(offset, limit)
  }

  getDownloadDirectory(): string {
    return getDownloadDir(this.settings)
  }

  pause(taskId: string): void {
    this.queue.pause(taskId)
  }

  resume(taskId: string): void {
    this.queue.resume(taskId)
  }

  verifyLocalFile(episodeId: string): { exists: boolean; episode: Episode } {
    const episode = this.episodes.findById(episodeId)
    if (!episode) throw new AppError('NOT_FOUND', '集数不存在')
    if (!episode.isDownloaded || !episode.localFilePath) {
      return { exists: false, episode }
    }
    if (!existsSync(episode.localFilePath)) {
      this.episodes.clearDownload(episodeId)
      const updated = this.episodes.findById(episodeId)
      return {
        exists: false,
        episode: updated ?? { ...episode, isDownloaded: false, localFilePath: null }
      }
    }
    return { exists: true, episode }
  }

  async cancel(taskId: string): Promise<void> {
    const task = this.downloads.findById(taskId)
    this.queue.cancel(taskId)
    if (!task) return

    const episode = this.episodes.findById(task.episodeId)
    this.downloads.delete(taskId)
    this.episodes.clearDownload(task.episodeId)
    if (episode) {
      const finalPath = join(getDownloadDir(this.settings), episode.podcastId, `${episode.id}.mp3`)
      await rm(`${finalPath}.part`, { force: true })
    }
  }
}

export const downloadService = new DownloadService()
