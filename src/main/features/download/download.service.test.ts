import { describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

process.env.BIU_PODCAST_DB_PATH = ':memory:'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/fake-userdata' },
  Notification: {
    isSupported: () => false,
    prototype: { show: () => undefined }
  }
}))

import { createTestDb, createTestSettings } from '../../test-utils/db'
import { DownloadService, downloadToFile } from './download.service'
import { EpisodeRepository } from '../episode/episode.repository'
import * as schema from '../../infra/db/schema'
import type { QueueTask } from './download-queue'

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * A runner that never resolves on its own — only rejects when the task is
 * aborted (pause/cancel). Simulates a long-lived download.
 */
function blockedRunner(
  _task: QueueTask,
  signal: AbortSignal
): Promise<{ localFilePath: string; totalBytes: number }> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')))
  })
}

function seedEpisode(db: ReturnType<typeof createTestDb>['db'], podcastId = 'pod-1'): string {
  const repo = new EpisodeRepository(db)
  db.insert(schema.podcasts)
    .values({
      id: podcastId,
      feedUrl: `https://example.com/feed-${podcastId}.xml`,
      title: `Podcast ${podcastId}`,
      description: null,
      coverUrl: null,
      author: null,
      language: null,
      isPaused: false,
      subscribedAt: 1700000000000,
      lastFetchedAt: 1700000000000,
      lastFetchStatus: 'ok'
    })
    .run()
  repo.insertMany(podcastId, [
    {
      title: 'EP1',
      descriptionHtml: null,
      publishedAt: 1700000000000,
      audioUrl: 'https://example.com/ep1.mp3',
      durationSec: 600,
      fileSizeBytes: 1024,
      guid: 'guid-1'
    }
  ])
  const row = db
    .select()
    .from(schema.episodes)
    .where(eq(schema.episodes.podcastId, podcastId))
    .get()
  return row!.id
}

describe('DownloadService', () => {
  it('enqueue adds a task and completes with injected runner', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const settings = createTestSettings()

    const runner = vi.fn(async (task: QueueTask) => {
      await wait(20)
      return { localFilePath: `/tmp/${task.episodeId}.mp3`, totalBytes: 1024 }
    })

    const service = new DownloadService({ db, settings, runner })
    const task = await service.enqueue(episodeId)
    expect(task.status).toBe('queued')

    await wait(100)
    const after = db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId)).get()
    expect(after?.isDownloaded).toBe(true)
    expect(after?.downloadStatus).toBe('completed')
  })

  it('enqueue throws ALREADY_DOWNLOADED when already downloaded', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const runner = vi.fn(async (task: QueueTask) => ({
      localFilePath: `/tmp/${task.episodeId}.mp3`,
      totalBytes: 1024
    }))
    const service = new DownloadService({ db, settings: createTestSettings(), runner })
    await service.enqueue(episodeId)
    await wait(80)

    await expect(service.enqueue(episodeId)).rejects.toThrow('已下载')
  })

  it('enqueue throws NOT_FOUND for missing episode', async () => {
    const { db } = createTestDb()
    const service = new DownloadService({ db, settings: createTestSettings() })
    await expect(service.enqueue('nope')).rejects.toThrow('集数不存在')
  })

  it('enqueue refuses when disk space is below the threshold', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const storage = {
      checkFreeSpace: vi.fn(async () => ({
        enough: false,
        freeBytes: 50 * 1024 * 1024,
        thresholdBytes: 500 * 1024 * 1024
      }))
    } as never
    const service = new DownloadService({
      db,
      settings: createTestSettings(),
      runner: blockedRunner,
      storage
    })

    await expect(service.enqueue(episodeId)).rejects.toThrow('磁盘空间不足')
    expect(service.list()).toHaveLength(0)
  })

  it('pause stops an active download', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const runner = vi.fn(blockedRunner)
    const service = new DownloadService({ db, settings: createTestSettings(), runner })
    const task = await service.enqueue(episodeId)
    await wait(50)

    service.pause(task.id)
    await wait(50)
    const after = db
      .select()
      .from(schema.downloadTasks)
      .where(eq(schema.downloadTasks.id, task.id))
      .get()
    expect(after?.status).toBe('paused')
  })

  it('cancel removes task and clears episode download state', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const runner = vi.fn(async (task: QueueTask) => {
      await wait(5000)
      return { localFilePath: `/tmp/${task.episodeId}.mp3`, totalBytes: 1024 }
    })
    const service = new DownloadService({ db, settings: createTestSettings(), runner })
    const task = await service.enqueue(episodeId)
    await wait(30)

    await service.cancel(task.id)
    const remaining = db.select().from(schema.downloadTasks).all()
    expect(remaining).toHaveLength(0)
  })

  it('verifyLocalFile marks missing file as not downloaded', () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const service = new DownloadService({ db, settings: createTestSettings() })

    const result = service.verifyLocalFile(episodeId)
    expect(result.exists).toBe(false)
    // mark as downloaded with a bogus path
    db.update(schema.episodes)
      .set({ isDownloaded: true, localFilePath: '/nonexistent/ep.mp3' })
      .where(eq(schema.episodes.id, episodeId))
      .run()

    const missing = service.verifyLocalFile(episodeId)
    expect(missing.exists).toBe(false)
    const after = db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId)).get()
    expect(after?.isDownloaded).toBe(false)
  })

  it('resume requeues a paused task', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const runner = vi.fn(blockedRunner)
    const service = new DownloadService({ db, settings: createTestSettings(), runner })
    const task = await service.enqueue(episodeId)
    await wait(30)
    service.pause(task.id)
    await wait(30)

    service.resume(task.id)
    await wait(30)
    const row = db
      .select()
      .from(schema.downloadTasks)
      .where(eq(schema.downloadTasks.id, task.id))
      .get()
    // resumed → downloading again
    expect(['queued', 'downloading'].includes(row!.status)).toBe(true)
  })

  it('list returns active tasks', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const runner = vi.fn(async (task: QueueTask) => {
      await wait(5000)
      return { localFilePath: `/tmp/${task.episodeId}.mp3`, totalBytes: 1024 }
    })
    const service = new DownloadService({ db, settings: createTestSettings(), runner })
    const task = await service.enqueue(episodeId)
    await wait(30)

    const tasks = service.list()
    expect(tasks.length).toBeGreaterThanOrEqual(1)
    expect(tasks.some((t) => t.id === task.id)).toBe(true)
  })

  it('start requeues interrupted tasks from database', async () => {
    const { db } = createTestDb()
    const episodeId = seedEpisode(db)
    const runner = vi.fn(async (task: QueueTask) => {
      await wait(5000)
      return { localFilePath: `/tmp/${task.episodeId}.mp3`, totalBytes: 1024 }
    })
    const service = new DownloadService({ db, settings: createTestSettings(), runner })
    const task = await service.enqueue(episodeId)
    await wait(30)

    // simulate interrupted: set status to downloading in db (as if app crashed)
    db.update(schema.downloadTasks)
      .set({ status: 'downloading' })
      .where(eq(schema.downloadTasks.id, task.id))
      .run()

    service.start()
    await wait(30)
    const row = db
      .select()
      .from(schema.downloadTasks)
      .where(eq(schema.downloadTasks.id, task.id))
      .get()
    expect(['queued', 'downloading'].includes(row!.status)).toBe(true)
  })

  it('enqueueMany enqueues all undownloaded episodes and reports counts', async () => {
    const { db } = createTestDb()
    // Three episodes in one podcast.
    const repo = new EpisodeRepository(db)
    db.insert(schema.podcasts)
      .values({
        id: 'pod-1',
        feedUrl: 'https://example.com/feed.xml',
        title: 'Pod',
        description: null,
        coverUrl: null,
        author: null,
        language: null,
        isPaused: false,
        subscribedAt: 1700000000000,
        lastFetchedAt: 1700000000000,
        lastFetchStatus: 'ok'
      })
      .run()
    repo.insertMany('pod-1', [
      {
        title: 'A',
        descriptionHtml: null,
        publishedAt: 1700000000000,
        audioUrl: 'https://x.com/a.mp3',
        durationSec: 60,
        fileSizeBytes: 10,
        guid: 'a'
      },
      {
        title: 'B',
        descriptionHtml: null,
        publishedAt: 1700000000001,
        audioUrl: 'https://x.com/b.mp3',
        durationSec: 60,
        fileSizeBytes: 10,
        guid: 'b'
      },
      {
        title: 'C',
        descriptionHtml: null,
        publishedAt: 1700000000002,
        audioUrl: 'https://x.com/c.mp3',
        durationSec: 60,
        fileSizeBytes: 10,
        guid: 'c'
      }
    ])
    const all = db.select().from(schema.episodes).all()
    const service = new DownloadService({
      db,
      settings: createTestSettings(),
      runner: blockedRunner
    })

    const result = await service.enqueueMany(all.map((e) => e.id))
    expect(result).toEqual({ enqueued: 3, skipped: 0 })
    expect(service.list()).toHaveLength(3)
  })

  it('enqueueMany skips downloaded and already-queued episodes', async () => {
    const { db } = createTestDb()
    const repo = new EpisodeRepository(db)
    db.insert(schema.podcasts)
      .values({
        id: 'pod-1',
        feedUrl: 'https://example.com/feed.xml',
        title: 'Pod',
        description: null,
        coverUrl: null,
        author: null,
        language: null,
        isPaused: false,
        subscribedAt: 1700000000000,
        lastFetchedAt: 1700000000000,
        lastFetchStatus: 'ok'
      })
      .run()
    repo.insertMany('pod-1', [
      {
        title: 'A',
        descriptionHtml: null,
        publishedAt: 1700000000000,
        audioUrl: 'https://x.com/a.mp3',
        durationSec: 60,
        fileSizeBytes: 10,
        guid: 'a'
      },
      {
        title: 'B',
        descriptionHtml: null,
        publishedAt: 1700000000001,
        audioUrl: 'https://x.com/b.mp3',
        durationSec: 60,
        fileSizeBytes: 10,
        guid: 'b'
      },
      {
        title: 'C',
        descriptionHtml: null,
        publishedAt: 1700000000002,
        audioUrl: 'https://x.com/c.mp3',
        durationSec: 60,
        fileSizeBytes: 10,
        guid: 'c'
      }
    ])
    const all = db.select().from(schema.episodes).all()
    // Mark B as downloaded; enqueue A first so it's already active.
    db.update(schema.episodes)
      .set({ isDownloaded: true, downloadStatus: 'completed' })
      .where(eq(schema.episodes.id, all.find((e) => e.title === 'B')!.id))
      .run()
    const service = new DownloadService({
      db,
      settings: createTestSettings(),
      runner: blockedRunner
    })
    await service.enqueue(all.find((e) => e.title === 'A')!.id)

    const result = await service.enqueueMany(all.map((e) => e.id))
    expect(result.enqueued).toBe(1) // only C
    expect(result.skipped).toBe(2) // A already queued, B downloaded
  })
})

// --- downloadToFile integration tests (default runner, mocked fetch) ---

function makeStreamResponse(
  body: string,
  opts: { status?: number; contentLength?: string | null } = {}
): {
  ok: boolean
  status: number
  body: ReadableStream<Uint8Array>
  headers: { get: (name: string) => string | null }
} {
  const { status = 200, contentLength = String(body.length) } = opts
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(body))
      controller.close()
    }
  })
  return {
    ok: status >= 200 && status < 300,
    status,
    body: stream,
    headers: {
      get: (name: string) => {
        if (name.toLowerCase() === 'content-length') return contentLength
        return null
      }
    }
  }
}

describe('DownloadService auto-download and concurrency', () => {
  function seedPodcastWithEpisodes(
    db: ReturnType<typeof createTestDb>['db'],
    options: {
      podcastId?: string
      count?: number
      isPaused?: boolean
      policy?: 'off' | 'latest-1' | 'latest-3' | 'latest-5' | null
    } = {}
  ): string[] {
    const podcastId = options.podcastId ?? 'pod-1'
    const count = options.count ?? 3
    db.insert(schema.podcasts)
      .values({
        id: podcastId,
        feedUrl: `https://example.com/feed-${podcastId}.xml`,
        title: `Podcast ${podcastId}`,
        description: null,
        coverUrl: null,
        author: null,
        language: null,
        isPaused: options.isPaused ?? false,
        autoDownloadPolicy: options.policy ?? null,
        subscribedAt: 1700000000000,
        lastFetchedAt: 1700000000000,
        lastFetchStatus: 'ok'
      })
      .run()
    const repo = new EpisodeRepository(db)
    repo.insertMany(
      podcastId,
      Array.from({ length: count }, (_, index) => ({
        title: `EP${index + 1}`,
        descriptionHtml: null,
        publishedAt: 1700000000000 + index,
        audioUrl: `https://example.com/ep${index + 1}.mp3`,
        durationSec: 600,
        fileSizeBytes: 1024,
        guid: `guid-${index + 1}`
      }))
    )
    return db
      .select()
      .from(schema.episodes)
      .where(eq(schema.episodes.podcastId, podcastId))
      .all()
      .sort((a, b) => a.publishedAt - b.publishedAt)
      .map((episode) => episode.id)
  }

  it('auto-download follows the global latest-1 policy', async () => {
    const { db } = createTestDb()
    const ids = seedPodcastWithEpisodes(db)
    const settings = createTestSettings()
    settings.set('autoDownloadPolicy', 'latest-1')
    const service = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => true
    })

    const result = await service.autoDownloadNewEpisodes('pod-1', ids)
    expect(result.enqueued).toBe(1)
    expect(service.list().map((task) => task.episodeId)).toEqual([ids[2]])
  })

  it('per-podcast policy overrides the global one (off)', async () => {
    const { db } = createTestDb()
    const ids = seedPodcastWithEpisodes(db, { policy: 'off' })
    const settings = createTestSettings()
    settings.set('autoDownloadPolicy', 'latest-3')
    const service = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => true
    })

    const result = await service.autoDownloadNewEpisodes('pod-1', ids)
    expect(result.enqueued).toBe(0)
    expect(service.list()).toHaveLength(0)
  })

  it('auto-download skips paused podcasts and offline state', async () => {
    const { db } = createTestDb()
    const pausedIds = seedPodcastWithEpisodes(db, { podcastId: 'paused', isPaused: true })
    const activeIds = seedPodcastWithEpisodes(db, { podcastId: 'active' })
    const settings = createTestSettings()
    settings.set('autoDownloadPolicy', 'latest-1')

    const pausedService = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => true
    })
    expect((await pausedService.autoDownloadNewEpisodes('paused', pausedIds)).enqueued).toBe(0)

    const offlineService = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => false
    })
    expect((await offlineService.autoDownloadNewEpisodes('active', activeIds)).enqueued).toBe(0)
    expect(pausedService.list()).toHaveLength(0)
  })

  it('auto-download honors latest-3 and returns early for empty or missing podcasts', async () => {
    const { db } = createTestDb()
    const ids = seedPodcastWithEpisodes(db, { count: 4 })
    const settings = createTestSettings()
    settings.set('autoDownloadPolicy', 'latest-3')
    const service = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => true
    })

    await service.autoDownloadNewEpisodes('pod-1', ids)
    expect(
      service
        .list()
        .map((task) => task.episodeId)
        .sort()
    ).toEqual([ids[1], ids[2], ids[3]].sort())
    expect(await service.autoDownloadNewEpisodes('pod-1', [])).toEqual({ enqueued: 0, skipped: 0 })
    expect(await service.autoDownloadNewEpisodes('missing', ids)).toEqual({
      enqueued: 0,
      skipped: ids.length
    })
  })

  it('auto-download skips when all candidates are played and when disk is full', async () => {
    const { db } = createTestDb()
    const ids = seedPodcastWithEpisodes(db)
    const episodes = new EpisodeRepository(db)
    for (const id of ids) episodes.markPlayed(id)
    const settings = createTestSettings()
    settings.set('autoDownloadPolicy', 'latest-3')
    const service = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => true
    })
    expect(await service.autoDownloadNewEpisodes('pod-1', ids)).toEqual({
      enqueued: 0,
      skipped: ids.length
    })

    const freshIds = seedPodcastWithEpisodes(db, { podcastId: 'fresh' })
    const fullService = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => true,
      storage: {
        checkFreeSpace: vi.fn(async () => ({
          enough: false,
          freeBytes: 1,
          thresholdBytes: 500 * 1024 * 1024
        }))
      } as never
    })
    expect(await fullService.autoDownloadNewEpisodes('fresh', freshIds)).toEqual({
      enqueued: 0,
      skipped: freshIds.length
    })
  })

  it('auto-download skips played episodes', async () => {
    const { db } = createTestDb()
    const ids = seedPodcastWithEpisodes(db)
    new EpisodeRepository(db).markPlayed(ids[2])
    const settings = createTestSettings()
    settings.set('autoDownloadPolicy', 'latest-1')
    const service = new DownloadService({
      db,
      settings,
      runner: blockedRunner,
      isOnline: () => true
    })

    await service.autoDownloadNewEpisodes('pod-1', ids)
    expect(service.list().map((task) => task.episodeId)).toEqual([ids[1]])
  })

  it('applies the persisted concurrency on startup', async () => {
    const { db } = createTestDb()
    const ids = seedPodcastWithEpisodes(db, { count: 3 })
    const settings = createTestSettings()
    settings.set('downloadConcurrency', 3)
    const service = new DownloadService({ db, settings, runner: blockedRunner })
    await service.enqueueMany(ids)
    await wait(20)
    expect(service.list().filter((task) => task.status === 'downloading')).toHaveLength(3)
  })

  it('setConcurrency changes how many downloads run at once', async () => {
    const { db } = createTestDb()
    const ids = seedPodcastWithEpisodes(db)
    const service = new DownloadService({
      db,
      settings: createTestSettings(),
      runner: blockedRunner
    })

    await service.enqueueMany(ids)
    await wait(30)
    expect(service.list().filter((task) => task.status === 'downloading')).toHaveLength(2)
    expect(service.list().filter((task) => task.status === 'queued')).toHaveLength(1)

    service.setConcurrency(3)
    await wait(30)
    expect(service.list().filter((task) => task.status === 'downloading')).toHaveLength(3)
  })
})

describe('downloadToFile', () => {
  it('downloads a full file when server returns 200', async () => {
    const { db } = createTestDb()
    const settings = createTestSettings()
    const dir = mkdtempSync(join(tmpdir(), 'biu-dl-'))
    settings.set('downloadPath', dir)
    const episodeId = seedEpisode(db)

    const mockedFetch = vi.fn().mockResolvedValue(makeStreamResponse('audio-data'))
    vi.stubGlobal('fetch', mockedFetch)

    const repo = new EpisodeRepository(db)
    const task: QueueTask = {
      id: 'task-1',
      episodeId,
      status: 'queued',
      progressBytes: 0,
      totalBytes: 10,
      retryCount: 0
    }
    const result = await downloadToFile(
      task,
      new AbortController().signal,
      () => {},
      repo,
      settings
    )
    expect(result.totalBytes).toBe(10)
    expect(result.localFilePath).toContain(`${episodeId}.mp3`)

    vi.unstubAllGlobals()
  })

  it('resumes with Range header when progressBytes > 0', async () => {
    const { db } = createTestDb()
    const settings = createTestSettings()
    const dir = mkdtempSync(join(tmpdir(), 'biu-dl2-'))
    settings.set('downloadPath', dir)
    const episodeId = seedEpisode(db)

    // Pre-seed the .part file with the already-downloaded 5 bytes (resume scenario)
    const episodeRow = db
      .select()
      .from(schema.episodes)
      .where(eq(schema.episodes.id, episodeId))
      .get()!
    const partDir = join(dir, episodeRow.podcastId)
    mkdirSync(partDir, { recursive: true })
    writeFileSync(join(partDir, `${episodeId}.mp3.part`), 'abcde')

    const mockedFetch = vi.fn().mockResolvedValue(
      makeStreamResponse('fghij', {
        status: 206,
        contentLength: '5'
      })
    )
    vi.stubGlobal('fetch', mockedFetch)

    const repo = new EpisodeRepository(db)
    const task: QueueTask = {
      id: 'task-2',
      episodeId,
      status: 'queued',
      progressBytes: 5,
      totalBytes: 10,
      retryCount: 0
    }
    const result = await downloadToFile(
      task,
      new AbortController().signal,
      () => {},
      repo,
      settings
    )
    expect(result.totalBytes).toBe(10)
    // Range header should have been sent
    const fetchCall = mockedFetch.mock.calls[0]
    expect(fetchCall[1].headers.Range).toBe('bytes=5-')

    vi.unstubAllGlobals()
  })

  it('throws DOWNLOAD_INCOMPLETE when body is shorter than content-length', async () => {
    const { db } = createTestDb()
    const settings = createTestSettings()
    const dir = mkdtempSync(join(tmpdir(), 'biu-dl3-'))
    settings.set('downloadPath', dir)
    const episodeId = seedEpisode(db)

    // content-length claims 100 but body is only 4 bytes
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(makeStreamResponse('abcd', { contentLength: '100' }))
    )

    const repo = new EpisodeRepository(db)
    const task: QueueTask = {
      id: 'task-3',
      episodeId,
      status: 'queued',
      progressBytes: 0,
      totalBytes: 100,
      retryCount: 0
    }
    await expect(
      downloadToFile(task, new AbortController().signal, () => {}, repo, settings)
    ).rejects.toThrow('不完整')

    vi.unstubAllGlobals()
  })
})
