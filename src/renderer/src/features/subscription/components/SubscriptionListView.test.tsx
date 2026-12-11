import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EpisodeSearchHit, Podcast } from '@shared/types'
import { ContextMenuHost } from '@/components/ContextMenuHost'
import { SubscriptionListView } from './SubscriptionListView'
import { useSubscriptionStore } from '../store'

function makePodcast(overrides: Partial<Podcast> = {}): Podcast {
  return {
    id: 'pod-1',
    feedUrl: 'https://example.com/feed.xml',
    title: '科技早知道',
    description: null,
    coverUrl: null,
    author: null,
    language: null,
    isPaused: false,
    subscribedAt: 1,
    lastFetchedAt: null,
    lastFetchStatus: null,
    unreadCount: 2,
    playedCount: 1,
    ...overrides
  }
}

function makeHit(title: string): EpisodeSearchHit {
  return {
    podcastTitle: '科技早知道',
    episode: {
      id: 'ep-1',
      podcastId: 'pod-1',
      title,
      descriptionHtml: null,
      publishedAt: 1700000000000,
      audioUrl: 'https://example.com/ep.mp3',
      durationSec: 600,
      fileSizeBytes: 1024,
      isPlayed: false,
      playbackPositionSec: 0,
      isDownloaded: true,
      localFilePath: '/tmp/ep.mp3',
      downloadStatus: 'completed',
      downloadedAt: 1700000000000,
      guid: 'g1'
    }
  }
}

describe('SubscriptionListView', () => {
  const refreshAll = vi.fn()
  const list = vi.fn()
  const listFolders = vi.fn()
  const search = vi.fn()
  const refresh = vi.fn()
  const setPaused = vi.fn()
  const remove = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    list.mockResolvedValue({ ok: true as const, data: [] })
    listFolders.mockResolvedValue({ ok: true as const, data: [] })
    refreshAll.mockResolvedValue({ ok: true as const, data: [] })
    search.mockResolvedValue({ ok: true as const, data: [] })
    refresh.mockResolvedValue({
      ok: true as const,
      data: { addedCount: 0, podcast: makePodcast() }
    })
    setPaused.mockResolvedValue({ ok: true as const, data: undefined })
    remove.mockResolvedValue({ ok: true as const, data: undefined })
    window.api = {
      subscription: {
        list,
        listFolders,
        refreshAll,
        refresh,
        setPaused,
        remove,
        onChanged: vi.fn(() => () => undefined)
      },
      episode: { search },
      clipboard: { writeText: vi.fn(async () => ({ ok: true as const, data: undefined })) }
    } as unknown as Window['api']
    useSubscriptionStore.setState({
      podcasts: [],
      folders: [],
      loading: false,
      error: null,
      query: '',
      sortKey: 'recent',
      refreshingAll: false,
      lastRefreshAdded: null
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('refreshes every feed instead of only reloading the local list', async () => {
    render(<SubscriptionListView onOpenPodcast={() => undefined} />)

    fireEvent.click(screen.getByRole('button', { name: '刷新全部' }))

    await waitFor(() => {
      expect(refreshAll).toHaveBeenCalledTimes(1)
    })
  })

  it('lets the user dismiss the refresh result banner', () => {
    useSubscriptionStore.setState({ lastRefreshAdded: 3 })
    render(<SubscriptionListView onOpenPodcast={() => undefined} />)

    expect(screen.getByText('发现 3 集新内容')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    expect(screen.queryByText('发现 3 集新内容')).not.toBeInTheDocument()
  })

  it('searches local episodes when the query changes', async () => {
    search.mockResolvedValueOnce({ ok: true as const, data: [makeHit('AI 周报')] })
    render(<SubscriptionListView onOpenPodcast={() => undefined} onOpenEpisode={() => undefined} />)

    fireEvent.change(screen.getByPlaceholderText('搜索播客或集数…'), {
      target: { value: 'AI' }
    })

    expect(await screen.findByText('AI 周报')).toBeInTheDocument()
    expect(search).toHaveBeenCalledWith({ query: 'AI', downloadedOnly: false })
  })

  it('refreshes a podcast from the app context menu', async () => {
    list.mockResolvedValue({ ok: true as const, data: [makePodcast()] })
    render(
      <>
        <SubscriptionListView onOpenPodcast={() => undefined} />
        <ContextMenuHost />
      </>
    )

    fireEvent.contextMenu(await screen.findByRole('button', { name: /科技早知道/ }))

    const menu = await screen.findByRole('menu', { name: '操作' })
    expect(within(menu).getByRole('menuitem', { name: '打开详情' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: '刷新' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: '复制链接' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: '暂停订阅' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: '取消订阅' })).toHaveClass('text-danger')

    fireEvent.click(within(menu).getByRole('menuitem', { name: '刷新' }))

    await waitFor(() => {
      expect(refresh).toHaveBeenCalledWith({ podcastId: 'pod-1' })
    })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('opens the unsubscribe dialog from the context menu without removing immediately', async () => {
    list.mockResolvedValue({ ok: true as const, data: [makePodcast()] })
    render(
      <>
        <SubscriptionListView onOpenPodcast={() => undefined} />
        <ContextMenuHost />
      </>
    )

    fireEvent.contextMenu(await screen.findByRole('button', { name: /科技早知道/ }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '取消订阅' }))

    expect(
      await screen.findByText(
        '确定取消订阅「科技早知道」吗？默认保留本地集数与已下载文件，便于日后重新订阅。'
      )
    ).toBeInTheDocument()
    expect(remove).not.toHaveBeenCalled()
  })

  it('groups podcasts under folder headers', async () => {
    list.mockResolvedValue({
      ok: true as const,
      data: [
        makePodcast({ id: 'pod-1', title: '科技早知道', folderId: 'f-tech', folderName: '技术' }),
        makePodcast({ id: 'pod-2', title: '新闻早餐', folderId: 'f-news', folderName: '新闻' })
      ]
    })
    listFolders.mockResolvedValue({
      ok: true as const,
      data: [
        { id: 'f-tech', name: '技术', createdAt: 1 },
        { id: 'f-news', name: '新闻', createdAt: 2 }
      ]
    })
    render(<SubscriptionListView onOpenPodcast={() => undefined} />)

    expect(await screen.findByRole('heading', { name: '技术' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '新闻' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /科技早知道/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /新闻早餐/ })).toBeInTheDocument()
  })

  it('filters the list to one folder', async () => {
    list.mockResolvedValue({
      ok: true as const,
      data: [
        makePodcast({ id: 'pod-1', title: '科技早知道', folderId: 'f-tech', folderName: '技术' }),
        makePodcast({ id: 'pod-2', title: '新闻早餐', folderId: 'f-news', folderName: '新闻' })
      ]
    })
    listFolders.mockResolvedValue({
      ok: true as const,
      data: [
        { id: 'f-tech', name: '技术', createdAt: 1 },
        { id: 'f-news', name: '新闻', createdAt: 2 }
      ]
    })
    render(<SubscriptionListView onOpenPodcast={() => undefined} />)

    expect(await screen.findByRole('button', { name: /新闻早餐/ })).toBeInTheDocument()
    const filter = screen.getByLabelText('筛选分类')
    fireEvent.pointerDown(filter)
    fireEvent.click(filter)
    fireEvent.click(await screen.findByRole('option', { name: '技术' }))
    expect(screen.getByRole('button', { name: /科技早知道/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /新闻早餐/ })).not.toBeInTheDocument()
  })
})
