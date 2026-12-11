import { Download, ListMusic, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { showContextMenu } from '@/lib/context-menu'
import { cn } from '@/lib/utils'
import type { Playlist, PlaylistItem } from '@shared/types'

import { useDownloadStore } from '@/features/download/store'
import * as playlistApi from '../api'
import { DeletePlaylistDialog } from '../components/DeletePlaylistDialog'
import { PlaylistNameDialog } from '../components/PlaylistNameDialog'
import { usePlaylistStore } from '../store'

interface PlaylistsPageProps {
  onBack: () => void
}

export function PlaylistsPage({ onBack }: PlaylistsPageProps): React.JSX.Element {
  const { t } = useTranslation()
  const { playlists, load, create, rename, remove } = usePlaylistStore()
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [items, setItems] = useState<PlaylistItem[]>([])
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [renameTarget, setRenameTarget] = useState<Playlist | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Playlist | null>(null)
  const enqueueMany = useDownloadStore((state) => state.enqueueMany)

  useEffect(() => {
    void load()
  }, [load])

  // Load items only when a playlist is selected; clearing the list on
  // deselect is handled by the click handler rather than a sync setState in
  // an effect.
  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    void playlistApi.listPlaylistItems(selectedId).then((r) => {
      if (!cancelled) setItems(r)
    })
    return () => {
      cancelled = true
    }
  }, [selectedId])

  const handleCreate = async (): Promise<void> => {
    if (!newName.trim()) return
    await create(newName.trim())
    setNewName('')
    setCreating(false)
  }

  const openRename = (playlist: Playlist): void => setRenameTarget(playlist)
  const openDelete = (playlist: Playlist): void => setDeleteTarget(playlist)

  const handleReorder = useCallback(
    async (from: number, to: number): Promise<void> => {
      if (!selectedId || from === to) return
      const next = [...items]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved!)
      setItems(next)
      await playlistApi.reorderPlaylist(
        selectedId,
        next.map((i) => i.episodeId)
      )
    },
    [selectedId, items]
  )

  const showPlaylistMenu = async (playlistId: string, event: React.MouseEvent): Promise<void> => {
    const id = await showContextMenu(
      [
        { id: 'rename', label: t('playlist.rename') },
        { id: 'delete', label: t('playlist.delete'), danger: true }
      ],
      event
    )
    const playlist = playlists.find((p) => p.id === playlistId)
    if (!playlist) return
    if (id === 'rename') openRename(playlist)
    if (id === 'delete') openDelete(playlist)
  }

  const showPlaylistItemMenu = async (
    item: PlaylistItem,
    event: React.MouseEvent
  ): Promise<void> => {
    if (!selectedId) return
    const id = await showContextMenu(
      [
        { id: 'removeFromPlaylist', label: t('playlist.removeItem') },
        { id: 'download', label: t('episode.download') }
      ],
      event
    )
    if (id === 'removeFromPlaylist') {
      await playlistApi.removeFromPlaylist(selectedId, item.episodeId)
      setItems((prev) => prev.filter((row) => row.id !== item.id))
    }
    if (id === 'download') await enqueueMany([item.episodeId])
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-line px-6 py-4">
        <button type="button" className="text-sm text-muted hover:text-ink" onClick={onBack}>
          {t('common.back')}
        </button>
        <h1 className="text-base font-semibold text-ink">{t('app.playlists')}</h1>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Left: playlist list */}
        <div className="flex w-64 shrink-0 flex-col border-r border-line">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm font-medium text-ink">{t('playlist.myPlaylists')}</span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('playlist.create')}
              onClick={() => setCreating(true)}
            >
              <Plus className="size-4" />
            </Button>
          </div>
          {creating ? (
            <div className="flex gap-2 px-4 pb-3">
              <Input
                autoFocus
                placeholder={t('playlist.createPlaceholder')}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreate()
                }}
              />
              <Button size="sm" onClick={() => void handleCreate()}>
                {t('common.confirm')}
              </Button>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {playlists.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm text-muted">{t('playlist.empty')}</p>
            ) : (
              playlists.map((playlist) => (
                <div
                  key={playlist.id}
                  className={cn(
                    'group mb-1 flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm',
                    selectedId === playlist.id
                      ? 'bg-amber-100 text-ink'
                      : 'text-muted-700 hover:bg-amber-100/50'
                  )}
                  onClick={() => setSelectedId(playlist.id)}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    void showPlaylistMenu(playlist.id, event)
                  }}
                >
                  <ListMusic className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
                  <span className="text-xs text-muted">{playlist.itemCount ?? 0}</span>
                  <div className="hidden gap-0.5 group-hover:flex">
                    <button
                      type="button"
                      aria-label={t('playlist.rename')}
                      className="rounded p-0.5 hover:bg-amber-200"
                      onClick={(e) => {
                        e.stopPropagation()
                        openRename(playlist)
                      }}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('playlist.delete')}
                      className="rounded p-0.5 text-danger hover:bg-danger/10"
                      onClick={(e) => {
                        e.stopPropagation()
                        openDelete(playlist)
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: selected playlist items */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {selectedId ? (
            <>
              <div className="mb-3 flex items-center gap-2">
                <div className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                  {playlists.find((p) => p.id === selectedId)?.name}
                </div>
                {items.length > 0 ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      // enqueueMany opens the download panel — the queue count
                      // there is the result feedback (no modal needed).
                      void enqueueMany(items.map((i) => i.episodeId))
                    }}
                  >
                    <Download className="size-3.5" />
                    {t('playlist.downloadAll')}
                  </Button>
                ) : null}
              </div>
              {items.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">{t('playlist.noItems')}</p>
              ) : (
                <div className="space-y-2">
                  {items.map((item, index) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragIndex(index)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null) void handleReorder(dragIndex, index)
                        setDragIndex(null)
                      }}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        void showPlaylistItemMenu(item, event)
                      }}
                      className={cn(
                        'flex cursor-grab items-center gap-3 rounded-md border border-line bg-surface px-4 py-2.5',
                        dragIndex === index && 'opacity-50'
                      )}
                    >
                      <span className="font-mono text-xs text-muted">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-ink">
                          {item.episodeTitle}
                        </div>
                        <div className="text-xs text-muted">{item.podcastTitle}</div>
                      </div>
                      <button
                        type="button"
                        aria-label={t('playlist.removeItem')}
                        className="text-xs text-muted hover:text-danger"
                        onClick={() => {
                          void playlistApi
                            .removeFromPlaylist(selectedId, item.episodeId)
                            .then(() => {
                              setItems((prev) => prev.filter((i) => i.id !== item.id))
                            })
                        }}
                      >
                        {t('playlist.removeItem')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted">
              {t('playlist.selectPrompt')}
            </div>
          )}
        </div>
      </div>

      {renameTarget ? (
        <PlaylistNameDialog
          open
          title={t('playlist.rename')}
          initialName={renameTarget.name}
          onOpenChange={(open) => {
            if (!open) setRenameTarget(null)
          }}
          onSubmit={async (name) => {
            await rename(renameTarget.id, name)
          }}
        />
      ) : null}
      {deleteTarget ? (
        <DeletePlaylistDialog
          open
          playlistName={deleteTarget.name}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null)
          }}
          onConfirm={async () => {
            await remove(deleteTarget.id)
            if (selectedId === deleteTarget.id) setSelectedId(null)
          }}
        />
      ) : null}
    </div>
  )
}
