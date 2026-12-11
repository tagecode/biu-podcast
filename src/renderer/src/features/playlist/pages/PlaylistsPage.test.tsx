import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Playlist, PlaylistItem } from '@shared/types'

import { useDownloadStore } from '@/features/download/store'
import { ContextMenuHost } from '@/components/ContextMenuHost'

import { PlaylistsPage } from './PlaylistsPage'
import { usePlaylistStore } from '../store'

function makePlaylist(overrides: Partial<Playlist> = {}): Playlist {
  return {
    id: 'pl-1',
    name: '晚间',
    createdAt: 1,
    itemCount: 1,
    ...overrides
  }
}

function makeItem(overrides: Partial<PlaylistItem> = {}): PlaylistItem {
  return {
    id: 'item-1',
    playlistId: 'pl-1',
    episodeId: 'ep-1',
    sortOrder: 0,
    addedAt: 1,
    episodeTitle: '第一集',
    podcastTitle: '科技早知道',
    ...overrides
  }
}

describe('PlaylistsPage context menu', () => {
  const rename = vi.fn()
  const deletePlaylist = vi.fn()
  const listItems = vi.fn()
  const removeItem = vi.fn()
  const enqueueMany = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    rename.mockResolvedValue({ ok: true as const, data: undefined })
    deletePlaylist.mockResolvedValue({ ok: true as const, data: undefined })
    listItems.mockResolvedValue({ ok: true as const, data: [makeItem()] })
    removeItem.mockResolvedValue({ ok: true as const, data: undefined })
    enqueueMany.mockResolvedValue({ enqueued: 1, skipped: 0 })
    window.api = {
      playlist: {
        list: vi.fn(async () => ({ ok: true as const, data: [makePlaylist()] })),
        rename,
        delete: deletePlaylist,
        listItems,
        removeItem
      }
    } as unknown as Window['api']
    usePlaylistStore.setState({
      playlists: [makePlaylist()],
      loading: false,
      error: null,
      load: vi.fn()
    })
    useDownloadStore.setState({ enqueueMany } as never)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renames a playlist from the context menu with the app dialog', async () => {
    render(
      <>
        <PlaylistsPage onBack={() => undefined} />
        <ContextMenuHost />
      </>
    )

    fireEvent.contextMenu(screen.getByText('晚间'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '重命名' }))
    const input = await screen.findByLabelText('列表名称')
    fireEvent.change(input, { target: { value: '夜间' } })
    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    await waitFor(() => {
      expect(rename).toHaveBeenCalledWith({ playlistId: 'pl-1', name: '夜间' })
    })
  })

  it('deletes a playlist from the context menu with the app dialog', async () => {
    render(
      <>
        <PlaylistsPage onBack={() => undefined} />
        <ContextMenuHost />
      </>
    )

    fireEvent.contextMenu(screen.getByText('晚间'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '删除播放列表' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '删除播放列表' }))
    await waitFor(() => {
      expect(deletePlaylist).toHaveBeenCalledWith({ playlistId: 'pl-1' })
    })
  })

  it('removes an episode from the playlist via the item context menu', async () => {
    render(
      <>
        <PlaylistsPage onBack={() => undefined} />
        <ContextMenuHost />
      </>
    )

    fireEvent.click(screen.getByText('晚间'))
    fireEvent.contextMenu(await screen.findByText('第一集'))
    fireEvent.click(await screen.findByRole('menuitem', { name: '移除' }))
    await waitFor(() => {
      expect(removeItem).toHaveBeenCalledWith({ playlistId: 'pl-1', episodeId: 'ep-1' })
    })
  })
})
