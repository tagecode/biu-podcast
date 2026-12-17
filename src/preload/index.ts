import { contextBridge, ipcRenderer, webUtils } from 'electron'

import { IPC_CHANNELS } from '@shared/ipc-channels'
import type {
  AppInfo,
  CleanupPreview,
  CleanupResult,
  StorageUsage,
  UpdateStatus,
  AddSubscriptionInput,
  CreateFolderInput,
  CreateNoteInput,
  CreatePlaylistInput,
  DeleteFolderInput,
  DiscoverSearchResult,
  DownloadTaskIdInput,
  DownloadHistoryInput,
  EnqueueDownloadInput,
  EnqueueManyDownloadInput,
  EpisodeIdInput,
  GetAdjacentInput,
  GetChaptersInput,
  SearchEpisodesInput,
  SearchPodcastsInput,
  GetEpisodeInput,
  ImportBackupInput,
  ImportOpmlItemsInput,
  ImportOpmlPathInput,
  ListEpisodesInput,
  MarkAllPlayedInput,
  MarkPlayedInput,
  MediaSessionUpdateInput,
  NoteIdInput,
  OpmlImportResult,
  OpmlPreviewResult,
  PlaybackCommand,
  PlaylistIdInput,
  PlaylistItemInput,
  RefreshSubscriptionInput,
  RegisteredShortcuts,
  RemoveSubscriptionInput,
  RenameFolderInput,
  RenamePlaylistInput,
  ReorderPlaylistInput,
  SaveQueueInput,
  SetPausedInput,
  SetPodcastFolderInput,
  SetAutoDownloadPolicyInput,
  SetSettingInput,
  ShortcutConfig,
  ShortcutSetInput,
  ShortcutSetResult,
  UpdateProgressInput,
  VerifyLocalInput
} from '@shared/ipc-contract'
import type { ImportPreview } from '@shared/backup'
import type {
  AppSettings,
  Chapter,
  DownloadTask,
  DownloadTaskStatus,
  Episode,
  EpisodeSearchHit,
  Folder,
  IpcResult,
  Note,
  PlaybackQueue,
  PlaybackSession,
  Playlist,
  PlaylistItem,
  Podcast
} from '@shared/types'
import type { EpisodeListPage } from '@shared/episode-list'

export type DownloadProgressPayload = {
  taskId: string
  episodeId: string
  status: DownloadTaskStatus
  progressBytes: number
  totalBytes: number | null
}

const api = {
  /** Sandbox preload can read process.platform; exposed sync so the title bar can inset immediately. */
  platform: process.platform,
  subscription: {
    add: (input: AddSubscriptionInput): Promise<IpcResult<Podcast>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.add, input),
    list: (): Promise<IpcResult<Podcast[]>> => ipcRenderer.invoke(IPC_CHANNELS.subscription.list),
    remove: (input: RemoveSubscriptionInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.remove, input),
    refresh: (
      input: RefreshSubscriptionInput
    ): Promise<IpcResult<{ addedCount: number; podcast: Podcast }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.refresh, input),
    refreshAll: (): Promise<IpcResult<Array<{ podcastId: string; addedCount: number }>>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.refreshAll),
    setPaused: (input: SetPausedInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.setPaused, input),
    previewOpml: (): Promise<IpcResult<OpmlPreviewResult | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.previewOpml),
    previewOpmlPath: (input: ImportOpmlPathInput): Promise<IpcResult<OpmlPreviewResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.previewOpmlPath, input),
    importOpmlItems: (input: ImportOpmlItemsInput): Promise<IpcResult<OpmlImportResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.importOpmlItems, input),
    exportOpml: (): Promise<IpcResult<{ filePath: string } | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.exportOpml),
    listFolders: (): Promise<IpcResult<Folder[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.listFolders),
    createFolder: (input: CreateFolderInput): Promise<IpcResult<Folder>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.createFolder, input),
    renameFolder: (input: RenameFolderInput): Promise<IpcResult<Folder>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.renameFolder, input),
    deleteFolder: (input: DeleteFolderInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.deleteFolder, input),
    setPodcastFolder: (input: SetPodcastFolderInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.setPodcastFolder, input),
    setAutoDownloadPolicy: (input: SetAutoDownloadPolicyInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.subscription.setAutoDownloadPolicy, input),
    onChanged: (callback: (podcasts: Podcast[]) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, podcasts: Podcast[]): void =>
        callback(podcasts)
      ipcRenderer.on(IPC_CHANNELS.subscription.changed, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.subscription.changed, listener)
    },
    onDeepLinkSubscribe: (callback: (feedUrl: string) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, feedUrl: string): void =>
        callback(feedUrl)
      ipcRenderer.on(IPC_CHANNELS.subscription.deepLinkSubscribe, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.subscription.deepLinkSubscribe, listener)
    }
  },
  discovery: {
    search: (input: SearchPodcastsInput): Promise<IpcResult<DiscoverSearchResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.discovery.search, input)
  },
  episode: {
    listByPodcast: (input: ListEpisodesInput): Promise<IpcResult<EpisodeListPage>> =>
      ipcRenderer.invoke(IPC_CHANNELS.episode.listByPodcast, input),
    getById: (input: GetEpisodeInput): Promise<IpcResult<Episode>> =>
      ipcRenderer.invoke(IPC_CHANNELS.episode.getById, input),
    markAllPlayed: (input: MarkAllPlayedInput): Promise<IpcResult<{ updated: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.episode.markAllPlayed, input),
    markPlayed: (input: MarkPlayedInput): Promise<IpcResult<{ changed: boolean }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.episode.markPlayed, input),
    getAdjacent: (
      input: GetAdjacentInput
    ): Promise<IpcResult<{ previous: Episode | null; next: Episode | null }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.episode.getAdjacent, input),
    getChapters: (input: GetChaptersInput): Promise<IpcResult<Chapter[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.episode.getChapters, input),
    search: (input: SearchEpisodesInput): Promise<IpcResult<EpisodeSearchHit[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.episode.search, input),
    onChanged: (callback: (payload: { podcastId: string }) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { podcastId: string }): void =>
        callback(payload)
      ipcRenderer.on(IPC_CHANNELS.episode.changed, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.episode.changed, listener)
    }
  },
  playback: {
    updateProgress: (input: UpdateProgressInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playback.updateProgress, input),
    getLastSession: (): Promise<IpcResult<PlaybackSession | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playback.getLastSession),
    getRegisteredShortcuts: (): Promise<IpcResult<RegisteredShortcuts>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playback.getRegisteredShortcuts),
    onCommand: (callback: (command: PlaybackCommand) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, command: PlaybackCommand): void =>
        callback(command)
      ipcRenderer.on(IPC_CHANNELS.playback.command, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.playback.command, listener)
    },
    onDeepLinkPlay: (callback: (episodeId: string) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, episodeId: string): void =>
        callback(episodeId)
      ipcRenderer.on(IPC_CHANNELS.playback.deepLinkPlay, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.playback.deepLinkPlay, listener)
    }
  },
  queue: {
    save: (input: SaveQueueInput): Promise<IpcResult<PlaybackQueue>> =>
      ipcRenderer.invoke(IPC_CHANNELS.queue.save, input),
    load: (): Promise<IpcResult<{ queue: PlaybackQueue; episodes: Episode[] } | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.queue.load)
  },
  mediaSession: {
    update: (input: MediaSessionUpdateInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.mediaSession.update, input)
  },
  shortcuts: {
    getConfig: (): Promise<IpcResult<ShortcutConfig>> =>
      ipcRenderer.invoke(IPC_CHANNELS.shortcuts.getConfig),
    set: (input: ShortcutSetInput): Promise<IpcResult<ShortcutSetResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.shortcuts.set, input),
    onApplied: (
      callback: (result: ShortcutSetResult & { command: PlaybackCommand }) => void
    ): (() => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        result: ShortcutSetResult & { command: PlaybackCommand }
      ): void => callback(result)
      ipcRenderer.on(IPC_CHANNELS.shortcuts.applied, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.shortcuts.applied, listener)
    }
  },
  download: {
    enqueue: (input: EnqueueDownloadInput): Promise<IpcResult<DownloadTask>> =>
      ipcRenderer.invoke(IPC_CHANNELS.download.enqueue, input),
    enqueueMany: (
      input: EnqueueManyDownloadInput
    ): Promise<IpcResult<{ enqueued: number; skipped: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.download.enqueueMany, input),
    list: (): Promise<IpcResult<DownloadTask[]>> => ipcRenderer.invoke(IPC_CHANNELS.download.list),
    history: (
      input: DownloadHistoryInput
    ): Promise<IpcResult<{ items: DownloadTask[]; total: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.download.history, input),
    getDir: (): Promise<IpcResult<string>> => ipcRenderer.invoke(IPC_CHANNELS.download.getDir),
    pause: (input: DownloadTaskIdInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.download.pause, input),
    resume: (input: DownloadTaskIdInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.download.resume, input),
    cancel: (input: DownloadTaskIdInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.download.cancel, input),
    verifyLocal: (
      input: VerifyLocalInput
    ): Promise<IpcResult<{ exists: boolean; episode: Episode }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.download.verifyLocal, input),
    onProgress: (callback: (payload: DownloadProgressPayload) => void): (() => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: DownloadProgressPayload
      ): void => callback(payload)
      ipcRenderer.on(IPC_CHANNELS.download.progress, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.download.progress, listener)
    }
  },
  settings: {
    get: (): Promise<IpcResult<AppSettings>> => ipcRenderer.invoke(IPC_CHANNELS.settings.get),
    set: (input: SetSettingInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.settings.set, input),
    chooseDirectory: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.settings.chooseDirectory, {}),
    openDirectory: (): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.settings.openDirectory, {})
  },
  dataPortability: {
    export: (): Promise<IpcResult<{ filePath: string } | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.dataPortability.export),
    previewImport: (): Promise<IpcResult<{ filePath: string; preview: ImportPreview } | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.dataPortability.previewImport),
    import: (input: ImportBackupInput): Promise<IpcResult<ImportPreview>> =>
      ipcRenderer.invoke(IPC_CHANNELS.dataPortability.import, input)
  },
  window: {
    minimize: (): Promise<IpcResult<void>> => ipcRenderer.invoke(IPC_CHANNELS.window.minimize, {}),
    maximize: (): Promise<IpcResult<void>> => ipcRenderer.invoke(IPC_CHANNELS.window.maximize, {}),
    close: (): Promise<IpcResult<void>> => ipcRenderer.invoke(IPC_CHANNELS.window.close, {}),
    isMaximized: (): Promise<IpcResult<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.window.isMaximized, {})
  },
  playlist: {
    create: (input: CreatePlaylistInput): Promise<IpcResult<Playlist>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playlist.create, input),
    list: (): Promise<IpcResult<Playlist[]>> => ipcRenderer.invoke(IPC_CHANNELS.playlist.list),
    rename: (input: RenamePlaylistInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playlist.rename, input),
    delete: (input: PlaylistIdInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playlist.delete, input),
    addItem: (input: PlaylistItemInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playlist.addItem, input),
    removeItem: (input: PlaylistItemInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playlist.removeItem, input),
    listItems: (input: PlaylistIdInput): Promise<IpcResult<PlaylistItem[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playlist.listItems, input),
    reorder: (input: ReorderPlaylistInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.playlist.reorder, input)
  },
  note: {
    create: (input: CreateNoteInput): Promise<IpcResult<Note>> =>
      ipcRenderer.invoke(IPC_CHANNELS.note.create, input),
    listByEpisode: (input: EpisodeIdInput): Promise<IpcResult<Note[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.note.listByEpisode, input),
    listAll: (): Promise<IpcResult<Note[]>> => ipcRenderer.invoke(IPC_CHANNELS.note.listAll),
    delete: (input: NoteIdInput): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.note.delete, input),
    export: (): Promise<IpcResult<{ filePath: string } | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.note.export)
  },
  app: {
    getInfo: (): Promise<IpcResult<AppInfo>> => ipcRenderer.invoke(IPC_CHANNELS.app.getInfo)
  },
  update: {
    check: (): Promise<IpcResult<void>> => ipcRenderer.invoke(IPC_CHANNELS.update.check, {}),
    download: (): Promise<IpcResult<void>> => ipcRenderer.invoke(IPC_CHANNELS.update.download, {}),
    install: (): Promise<IpcResult<void>> => ipcRenderer.invoke(IPC_CHANNELS.update.install, {}),
    getStatus: (): Promise<IpcResult<UpdateStatus>> =>
      ipcRenderer.invoke(IPC_CHANNELS.update.getStatus),
    onStatus: (callback: (status: UpdateStatus) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatus): void =>
        callback(status)
      ipcRenderer.on(IPC_CHANNELS.update.status, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.update.status, listener)
    }
  },
  storage: {
    usage: (): Promise<IpcResult<StorageUsage>> => ipcRenderer.invoke(IPC_CHANNELS.storage.usage),
    cleanupPreview: (): Promise<IpcResult<CleanupPreview>> =>
      ipcRenderer.invoke(IPC_CHANNELS.storage.cleanupPreview),
    cleanupRun: (): Promise<IpcResult<CleanupResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.storage.cleanupRun, {})
  },
  cleanup: {
    clearCache: (): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.cleanup.clearCache, {}),
    clearAllData: (): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.cleanup.clearAllData, {})
  },
  diagnostics: {
    export: (): Promise<IpcResult<{ filePath: string } | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.diagnostics.export, {})
  },
  files: {
    getPathForFile: (file: File): string => webUtils.getPathForFile(file)
  },
  clipboard: {
    writeText: (text: string): Promise<IpcResult<void>> =>
      ipcRenderer.invoke(IPC_CHANNELS.clipboard.writeText, { text }),
    readText: (): Promise<IpcResult<string>> =>
      ipcRenderer.invoke(IPC_CHANNELS.clipboard.readText, {})
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
} else {
  // @ts-expect-error fallback for dev without isolation
  window.api = api
}
