import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DiscoverSearchResult, DiscoveredPodcast } from '@shared/ipc-contract'
import { DiscoverDialog } from './DiscoverDialog'

function makeItem(overrides: Partial<DiscoveredPodcast> = {}): DiscoveredPodcast {
  return {
    appleId: 123456,
    title: '科技早知道',
    author: '声动活泼',
    coverUrl: null,
    feedUrl: 'https://example.com/feed.xml',
    episodeCount: 42,
    genre: 'Technology',
    subscribed: false,
    ...overrides
  }
}

function makeResult(items: DiscoveredPodcast[], query = '科技'): DiscoverSearchResult {
  return { query, items }
}

describe('DiscoverDialog', () => {
  const search = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    window.api = { discovery: { search } } as unknown as Window['api']
  })

  afterEach(() => {
    cleanup()
  })

  it('searches the catalog and subscribes to a result', async () => {
    const user = userEvent.setup()
    const onSubscribe = vi.fn(async () => undefined)
    search.mockResolvedValue({ ok: true as const, data: makeResult([makeItem()]) })
    render(<DiscoverDialog open onOpenChange={() => undefined} onSubscribe={onSubscribe} />)

    await user.type(screen.getByPlaceholderText('搜索播客名称、主播或关键词'), '  科技  ')
    await user.click(screen.getByRole('button', { name: '搜索' }))

    expect(await screen.findByText('科技早知道')).toBeInTheDocument()
    expect(search).toHaveBeenCalledWith({ query: '科技', limit: 25, country: 'CN' })

    await user.click(screen.getByRole('button', { name: '订阅' }))

    await waitFor(() => {
      expect(onSubscribe).toHaveBeenCalledWith('https://example.com/feed.xml')
    })
    expect(screen.getByRole('button', { name: '已订阅' })).toBeDisabled()
  })

  it('shows already-subscribed results as disabled', async () => {
    const user = userEvent.setup()
    search.mockResolvedValue({
      ok: true as const,
      data: makeResult([makeItem({ subscribed: true })])
    })
    render(
      <DiscoverDialog open onOpenChange={() => undefined} onSubscribe={vi.fn(async () => {})} />
    )

    await user.type(screen.getByPlaceholderText('搜索播客名称、主播或关键词'), '科技')
    await user.click(screen.getByRole('button', { name: '搜索' }))

    expect(await screen.findByRole('button', { name: '已订阅' })).toBeDisabled()
  })

  it('explains an empty result set', async () => {
    const user = userEvent.setup()
    search.mockResolvedValue({ ok: true as const, data: makeResult([]) })
    render(
      <DiscoverDialog open onOpenChange={() => undefined} onSubscribe={vi.fn(async () => {})} />
    )

    await user.type(screen.getByPlaceholderText('搜索播客名称、主播或关键词'), '不存在')
    await user.click(screen.getByRole('button', { name: '搜索' }))

    expect(await screen.findByText('没有找到相关播客，换个关键词试试。')).toBeInTheDocument()
  })

  it('surfaces main-process search errors', async () => {
    const user = userEvent.setup()
    search.mockResolvedValue({
      ok: false as const,
      error: { code: 'NETWORK_ERROR', message: '当前无网络或连接失败，请稍后重试' }
    })
    render(
      <DiscoverDialog open onOpenChange={() => undefined} onSubscribe={vi.fn(async () => {})} />
    )

    await user.type(screen.getByPlaceholderText('搜索播客名称、主播或关键词'), '科技')
    await user.click(screen.getByRole('button', { name: '搜索' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('当前无网络或连接失败，请稍后重试')
  })

  it('keeps the result available when subscribing fails', async () => {
    const user = userEvent.setup()
    search.mockResolvedValue({ ok: true as const, data: makeResult([makeItem()]) })
    const onSubscribe = vi.fn(async () => {
      throw new Error('该订阅源已存在')
    })
    render(<DiscoverDialog open onOpenChange={() => undefined} onSubscribe={onSubscribe} />)

    await user.type(screen.getByPlaceholderText('搜索播客名称、主播或关键词'), '科技')
    await user.click(screen.getByRole('button', { name: '搜索' }))
    await user.click(await screen.findByRole('button', { name: '订阅' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('该订阅源已存在')
    expect(screen.getByRole('button', { name: '订阅' })).toBeEnabled()
  })

  it('disables search until a keyword is entered', () => {
    render(
      <DiscoverDialog open onOpenChange={() => undefined} onSubscribe={vi.fn(async () => {})} />
    )

    expect(screen.getByRole('button', { name: '搜索' })).toBeDisabled()
  })
})
