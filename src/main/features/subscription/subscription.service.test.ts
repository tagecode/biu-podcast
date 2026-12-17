import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mkdtempSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { readFile, writeFile } from 'fs/promises'

process.env.BIU_PODCAST_DB_PATH = ':memory:'

// Mock dialog up-front so the OPML import/export flows can be driven headlessly.
const dialogState = vi.hoisted(() => {
  return {
    openResult: null as { canceled: boolean; filePaths: string[] } | null,
    saveResult: null as { canceled: boolean; filePath?: string } | null
  }
})

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/fake-userdata' },
  dialog: {
    showOpenDialog: vi.fn(async () => dialogState.openResult),
    showSaveDialog: vi.fn(async () => dialogState.saveResult)
  }
}))

import { createMemoryDb } from '../../infra/db/client'
import { CREATE_TABLES_SQL } from '../../test-utils/db'
import { SettingsStore } from '../../infra/settings/store'
import { SubscriptionService } from './subscription.service'
import { CoverCache } from './cover-cache'
import { AppError } from '@shared/errors'

const TMP = mkdtempSync(join(tmpdir(), 'biu-svc-'))

vi.mock('./feed-parser', () => ({
  fetchAndParseFeed: vi.fn()
}))

import { fetchAndParseFeed } from './feed-parser'
import * as schema from '../../infra/db/schema'
import { eq } from 'drizzle-orm'
import type { ParsedFeed } from '@shared/types'

const mockFetch = fetchAndParseFeed as ReturnType<typeof vi.fn>

function makeFeed(overrides: Partial<ParsedFeed> = {}): ParsedFeed {
  return {
    title: 'Test Podcast',
    description: 'A test feed',
    coverUrl: null,
    author: 'Tester',
    language: 'en',
    episodes: [
      {
        title: 'EP1',
        descriptionHtml: '<p>hello</p>',
        publishedAt: 1700000000000,
        audioUrl: 'https://example.com/ep1.mp3',
        durationSec: 600,
        fileSizeBytes: 1024,
        guid: 'guid-1'
      }
    ],
    ...overrides
  }
}

function setup(): {
  db: ReturnType<typeof createMemoryDb>['db']
  sqlite: ReturnType<typeof createMemoryDb>['sqlite']
  settings: SettingsStore
} {
  const { db, sqlite } = createMemoryDb()
  sqlite.exec(CREATE_TABLES_SQL)
  return { db, sqlite, settings: new SettingsStore({ cwd: TMP }) }
}

describe('SubscriptionService', () => {
  beforeEach(() => {
    mockFetch.mockReset()
    dialogState.openResult = null
    dialogState.saveResult = null
  })

  it('add: inserts podcast + episodes when feed parses', async () => {
    const { db, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })

    const podcast = await service.add('https://example.com/feed.xml')

    expect(podcast.title).toBe('Test Podcast')
    expect(podcast.feedUrl).toContain('example.com/feed.xml')
    expect(podcast.unreadCount).toBe(1)

    const rows = db.select().from(schema.podcasts).all()
    expect(rows).toHaveLength(1)
    expect(db.select().from(schema.episodes).all()).toHaveLength(1)
  })

  it('add: throws ALREADY_SUBSCRIBED when feedUrl already exists', async () => {
    const { db, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    await service.add('https://example.com/feed.xml')

    await expect(service.add('https://example.com/feed.xml')).rejects.toThrow('已订阅')
  })

  it('list: returns podcasts with unread count', async () => {
    const { db, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    await service.add('https://example.com/feed.xml')

    const list = service.list()
    expect(list).toHaveLength(1)
    expect(list[0]?.unreadCount).toBe(1)
  })

  it('refresh: adds new episodes and updates metadata', async () => {
    const { db, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    const podcast = await service.add('https://example.com/feed.xml')

    // Second refresh returns a new episode
    mockFetch.mockResolvedValueOnce(
      makeFeed({
        title: 'Renamed Podcast',
        episodes: [
          {
            title: 'EP1',
            descriptionHtml: '<p>hello</p>',
            publishedAt: 1700000000000,
            audioUrl: 'https://example.com/ep1.mp3',
            durationSec: 600,
            fileSizeBytes: 1024,
            guid: 'guid-1'
          },
          {
            title: 'EP2',
            descriptionHtml: null,
            publishedAt: 1700001000000,
            audioUrl: 'https://example.com/ep2.mp3',
            durationSec: 300,
            fileSizeBytes: 512,
            guid: 'guid-2'
          }
        ]
      })
    )

    const result = await service.refresh(podcast.id)
    expect(result.addedCount).toBe(1)
    expect(result.podcast.title).toBe('Renamed Podcast')
    expect(db.select().from(schema.episodes).all()).toHaveLength(2)
  })

  it('refresh notifies only newly inserted episode ids', async () => {
    const { db, settings } = setup()
    const onEpisodesAdded = vi.fn()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings, onEpisodesAdded })
    const podcast = await service.add('https://example.com/feed.xml')
    expect(onEpisodesAdded).not.toHaveBeenCalled()

    mockFetch.mockResolvedValueOnce(
      makeFeed({
        episodes: [
          {
            title: 'EP1',
            descriptionHtml: null,
            publishedAt: 1700000000000,
            audioUrl: 'https://example.com/ep1.mp3',
            durationSec: 600,
            fileSizeBytes: 1024,
            guid: 'guid-1'
          },
          {
            title: 'EP2',
            descriptionHtml: null,
            publishedAt: 1700001000000,
            audioUrl: 'https://example.com/ep2.mp3',
            durationSec: 300,
            fileSizeBytes: 512,
            guid: 'guid-2'
          }
        ]
      })
    )
    await service.refresh(podcast.id)
    const newId = db
      .select()
      .from(schema.episodes)
      .all()
      .find((episode) => episode.title === 'EP2')!.id
    expect(onEpisodesAdded).toHaveBeenCalledTimes(1)
    expect(onEpisodesAdded).toHaveBeenCalledWith(podcast.id, [newId])
  })

  it('refresh does not auto-download for paused podcasts', async () => {
    const { db, settings } = setup()
    const onEpisodesAdded = vi.fn()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings, onEpisodesAdded })
    const podcast = await service.add('https://example.com/feed.xml')
    service.setPaused(podcast.id, true)

    mockFetch.mockResolvedValueOnce(
      makeFeed({
        episodes: [
          {
            title: 'EP1',
            descriptionHtml: null,
            publishedAt: 1700000000000,
            audioUrl: 'https://example.com/ep1.mp3',
            durationSec: 600,
            fileSizeBytes: 1024,
            guid: 'guid-1'
          },
          {
            title: 'EP2',
            descriptionHtml: null,
            publishedAt: 1700001000000,
            audioUrl: 'https://example.com/ep2.mp3',
            durationSec: 300,
            fileSizeBytes: 512,
            guid: 'guid-2'
          }
        ]
      })
    )
    await service.refresh(podcast.id)
    expect(onEpisodesAdded).not.toHaveBeenCalled()
  })

  it('setAutoDownloadPolicy persists per-podcast override and null clears it', async () => {
    const { db, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    const podcast = await service.add('https://example.com/feed.xml')

    service.setAutoDownloadPolicy(podcast.id, 'latest-3')
    expect(service.list()[0].autoDownloadPolicy).toBe('latest-3')

    service.setAutoDownloadPolicy(podcast.id, null)
    expect(service.list()[0].autoDownloadPolicy).toBeNull()

    expect(() => service.setAutoDownloadPolicy('missing', 'off')).toThrow('播客不存在')
  })

  it('refresh: on failure keeps data and records failure status', async () => {
    const { db, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    const podcast = await service.add('https://example.com/feed.xml')

    mockFetch.mockRejectedValue(new AppError('TIMEOUT', '请求超时'))
    await expect(service.refresh(podcast.id)).rejects.toThrow('请求超时')

    // data preserved
    expect(db.select().from(schema.episodes).all()).toHaveLength(1)
    const row = db.select().from(schema.podcasts).where(eq(schema.podcasts.id, podcast.id)).get()
    expect(row?.lastFetchStatus).toBe('timeout')
  })

  it('remove: deleteData=true cascades and cleans files', async () => {
    const { db, sqlite, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    const podcast = await service.add('https://example.com/feed.xml')

    // set a local file path on the episode so remove cleans it up
    db.update(schema.episodes).set({ isDownloaded: true, localFilePath: '/tmp/ep1.mp3' }).run()

    await service.remove(podcast.id, true)
    expect(db.select().from(schema.podcasts).all()).toHaveLength(0)
    expect(db.select().from(schema.episodes).all()).toHaveLength(0)
    sqlite.close()
  })

  it('remove: deleteData=false soft-unsubscribes (keeps data)', async () => {
    const { db, sqlite, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    const podcast = await service.add('https://example.com/feed.xml')

    await service.remove(podcast.id, false)
    const rows = db.select().from(schema.podcasts).all()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.unsubscribedAt).not.toBeNull()
    // episodes retained
    expect(db.select().from(schema.episodes).all()).toHaveLength(1)
    sqlite.close()
  })

  it('remove: throws NOT_FOUND for missing podcast', async () => {
    const { db, settings } = setup()
    const service = new SubscriptionService({ db, settings })
    await expect(service.remove('nope', true)).rejects.toThrow('播客不存在')
  })

  it('add: re-activates a soft-unsubscribed podcast instead of UNIQUE conflict', async () => {
    const { db, sqlite, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })

    // Subscribe, then soft-unsubscribe (keep data).
    const podcast = await service.add('https://example.com/feed.xml')
    await service.remove(podcast.id, false)

    // Re-subscribe with the same feed URL.
    mockFetch.mockResolvedValueOnce(makeFeed({ title: 'Re-activated' }))
    const reactivated = await service.add('https://example.com/feed.xml')

    // Same record, re-activated; feed_url UNIQUE was not violated.
    expect(reactivated.id).toBe(podcast.id)
    expect(reactivated.title).toBe('Re-activated')
    const rows = db.select().from(schema.podcasts).all()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.unsubscribedAt).toBeNull()
    // Episodes kept and merged without duplicates.
    expect(db.select().from(schema.episodes).all()).toHaveLength(1)
    sqlite.close()
  })

  it('setPaused: toggles isPaused', async () => {
    const { db, sqlite, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })
    const podcast = await service.add('https://example.com/feed.xml')

    service.setPaused(podcast.id, true)
    let row = db.select().from(schema.podcasts).where(eq(schema.podcasts.id, podcast.id)).get()
    expect(row?.isPaused).toBe(true)

    service.setPaused(podcast.id, false)
    row = db.select().from(schema.podcasts).where(eq(schema.podcasts.id, podcast.id)).get()
    expect(row?.isPaused).toBe(false)
    sqlite.close()
  })

  it('setPaused: throws NOT_FOUND for missing podcast', () => {
    const { db, settings } = setup()
    const service = new SubscriptionService({ db, settings })
    expect(() => service.setPaused('nope', true)).toThrow('播客不存在')
  })

  it('refreshAll: refreshes active podcasts and skips paused', async () => {
    const { db, sqlite, settings } = setup()
    mockFetch.mockResolvedValue(makeFeed())
    const service = new SubscriptionService({ db, settings })

    const p1 = await service.add('https://example.com/one.xml')
    const p2 = await service.add('https://example.com/two.xml')
    // Pause p2 — it must not be refreshed.
    service.setPaused(p2.id, true)

    // Second call: p1 gets one new episode, p2 skipped.
    mockFetch.mockReset()
    mockFetch.mockResolvedValueOnce(
      makeFeed({
        episodes: [
          makeFeed().episodes[0]!,
          {
            title: 'EP-NEW',
            descriptionHtml: null,
            publishedAt: 1700002000000,
            audioUrl: 'https://example.com/new.mp3',
            durationSec: 300,
            fileSizeBytes: 512,
            guid: 'guid-new'
          }
        ]
      })
    )

    const results = await service.refreshAll()
    const p1Result = results.find((r) => r.podcastId === p1.id)
    expect(p1Result?.addedCount).toBe(1)
    // p2 was paused → refreshAll should not have produced a result for it.
    expect(results.find((r) => r.podcastId === p2.id)).toBeUndefined()
    sqlite.close()
  })

  it('importOpmlFromFile: imports feeds, skips duplicates, records failures', async () => {
    const { db, sqlite, settings } = setup()
    const service = new SubscriptionService({ db, settings })
    // Pre-subscribe one feed so the import treats it as a duplicate.
    mockFetch.mockImplementation(async (url: string) => {
      if (url === 'not-a-url') throw new Error('invalid url')
      return makeFeed()
    })
    await service.add('https://example.com/existing.xml')

    // OPML file with 3 outlines: one existing, one valid new, one invalid URL.
    const opmlPath = join(TMP, 'import.opml')
    await writeFile(
      opmlPath,
      [
        '<opml version="2.0"><body>',
        '<outline type="rss" text="Existing" xmlUrl="https://example.com/existing.xml"/>',
        '<outline type="rss" text="New" xmlUrl="https://example.com/new.xml"/>',
        '<outline type="rss" text="Bad" xmlUrl="not-a-url"/>',
        '</body></opml>'
      ].join(''),
      'utf8'
    )

    dialogState.openResult = { canceled: false, filePaths: [opmlPath] }
    const result = await service.importOpmlFromFile()
    expect(result).not.toBeNull()
    expect(result!.added).toBe(1) // "New"
    expect(result!.skipped).toBe(1) // "Existing"
    expect(result!.failed).toHaveLength(1) // "Bad"

    // The valid new feed landed in the DB.
    const all = service.list()
    expect(all.some((p) => p.feedUrl === 'https://example.com/new.xml')).toBe(true)
    sqlite.close()
  })

  it('importOpmlFromFile: returns null when the open dialog is canceled', async () => {
    const { db, sqlite, settings } = setup()
    dialogState.openResult = { canceled: true, filePaths: [] }
    const service = new SubscriptionService({ db, settings })
    expect(await service.importOpmlFromFile()).toBeNull()
    sqlite.close()
  })

  it('importOpmlItems assigns folder on new adds only', async () => {
    const { db, sqlite, settings } = setup()
    const service = new SubscriptionService({ db, settings })
    mockFetch.mockResolvedValue(makeFeed({ title: 'Existing' }))
    const existing = await service.add('https://example.com/old.xml')
    const organized = service.createFolder('已整理')
    service.setPodcastFolder(existing.id, organized.id)

    mockFetch.mockResolvedValue(makeFeed({ title: 'New Show' }))
    const result = await service.importOpmlItems([
      { title: 'Existing', feedUrl: 'https://example.com/old.xml', folderName: '技术' },
      { title: 'New Show', feedUrl: 'https://example.com/new.xml', folderName: '技术' }
    ])

    expect(result.added).toBe(1)
    expect(result.skipped).toBe(1)
    const listed = service.list()
    expect(listed.find((p) => p.id === existing.id)?.folderName).toBe('已整理')
    expect(listed.find((p) => p.feedUrl === 'https://example.com/new.xml')?.folderName).toBe('技术')
    sqlite.close()
  })

  it('exportOpmlToFile: writes a valid OPML with all subscriptions', async () => {
    const { db, sqlite, settings } = setup()
    const service = new SubscriptionService({ db, settings })
    mockFetch.mockResolvedValue(makeFeed())
    await service.add('https://example.com/one.xml')
    await service.add('https://example.com/two.xml')

    const outPath = join(TMP, 'export.opml')
    dialogState.saveResult = { canceled: false, filePath: outPath }
    const result = await service.exportOpmlToFile()
    expect(result?.filePath).toBe(outPath)

    const xml = await readFile(outPath, 'utf8')
    expect(xml).toContain('<?xml')
    expect(xml).toContain('https://example.com/one.xml')
    expect(xml).toContain('https://example.com/two.xml')
    expect(xml).toContain('outline')
    sqlite.close()
  })

  it('exportOpmlToFile: returns null when the save dialog is canceled', async () => {
    const { db, sqlite, settings } = setup()
    dialogState.saveResult = { canceled: true }
    const service = new SubscriptionService({ db, settings })
    expect(await service.exportOpmlToFile()).toBeNull()
    sqlite.close()
  })

  it('refreshAll: continues past an individual feed failure', async () => {
    const { db, sqlite, settings } = setup()
    const service = new SubscriptionService({ db, settings })
    mockFetch.mockResolvedValue(makeFeed())
    const p1 = await service.add('https://example.com/ok.xml')
    const p2 = await service.add('https://example.com/bad.xml')

    // p1 succeeds, p2's refresh rejects.
    mockFetch.mockReset()
    mockFetch.mockResolvedValueOnce(makeFeed())
    mockFetch.mockRejectedValueOnce(new Error('network down'))

    const results = await service.refreshAll()
    const p1Result = results.find((r) => r.podcastId === p1.id)
    const p2Result = results.find((r) => r.podcastId === p2.id)
    expect(p1Result?.addedCount).toBe(0)
    expect(p2Result?.addedCount).toBe(0)
    expect(results).toHaveLength(2)
    sqlite.close()
  })

  it('add caches the cover and list() exposes the local path', async () => {
    const { db, settings } = setup()
    const coverDir = mkdtempSync(join(tmpdir(), 'biu-covers-svc-'))
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const covers = new CoverCache({
      dir: coverDir,
      fetchFn: vi.fn(async () => ({
        ok: true,
        headers: { get: () => 'image/png' },
        arrayBuffer: async () => png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength)
      })) as unknown as typeof fetch
    })
    mockFetch.mockResolvedValue(makeFeed({ coverUrl: 'https://example.com/cover.png' }))
    const service = new SubscriptionService({ db, settings, covers })

    const podcast = await service.add('https://example.com/feed.xml')
    expect(podcast.coverLocalPath).toBe(join(coverDir, `${podcast.id}.png`))
    expect(existsSync(podcast.coverLocalPath!)).toBe(true)
    expect(service.list()[0]?.coverLocalPath).toBe(podcast.coverLocalPath)
  })

  it('add still succeeds when cover download fails', async () => {
    const { db, settings } = setup()
    const covers = new CoverCache({
      dir: mkdtempSync(join(tmpdir(), 'biu-covers-fail-')),
      fetchFn: vi.fn(async () => {
        throw new Error('offline')
      }) as unknown as typeof fetch
    })
    mockFetch.mockResolvedValue(makeFeed({ coverUrl: 'https://example.com/cover.png' }))
    const service = new SubscriptionService({ db, settings, covers })

    const podcast = await service.add('https://example.com/feed.xml')
    expect(podcast.id).toBeTruthy()
    expect(podcast.coverUrl).toBe('https://example.com/cover.png')
    expect(podcast.coverLocalPath).toBeNull()
  })
})
