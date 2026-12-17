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
import type { EpisodeListPage } from '@shared/episode-list'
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

type DownloadProgressPayload = {
  taskId: string
  episodeId: string
  status: DownloadTaskStatus
  progressBytes: number
  totalBytes: number | null
}

declare global {
  interface Window {
    api: {
      /** process.platform from the sandbox preload (darwin / win32 / linux). */
      platform: string
      subscription: {
        add: (input: AddSubscriptionInput) => Promise<IpcResult<Podcast>>
        list: () => Promise<IpcResult<Podcast[]>>
        remove: (input: RemoveSubscriptionInput) => Promise<IpcResult<void>>
        refresh: (
          input: RefreshSubscriptionInput
        ) => Promise<IpcResult<{ addedCount: number; podcast: Podcast }>>
        refreshAll: () => Promise<IpcResult<Array<{ podcastId: string; addedCount: number }>>>
        setPaused: (input: SetPausedInput) => Promise<IpcResult<void>>
        previewOpml: () => Promise<IpcResult<OpmlPreviewResult | null>>
        previewOpmlPath: (input: ImportOpmlPathInput) => Promise<IpcResult<OpmlPreviewResult>>
        importOpmlItems: (input: ImportOpmlItemsInput) => Promise<IpcResult<OpmlImportResult>>
        exportOpml: () => Promise<IpcResult<{ filePath: string } | null>>
        listFolders: () => Promise<IpcResult<Folder[]>>
        createFolder: (input: CreateFolderInput) => Promise<IpcResult<Folder>>
        renameFolder: (input: RenameFolderInput) => Promise<IpcResult<Folder>>
        deleteFolder: (input: DeleteFolderInput) => Promise<IpcResult<void>>
        setPodcastFolder: (input: SetPodcastFolderInput) => Promise<IpcResult<void>>
        setAutoDownloadPolicy: (input: SetAutoDownloadPolicyInput) => Promise<IpcResult<void>>
        onChanged: (callback: (podcasts: Podcast[]) => void) => () => void
        onDeepLinkSubscribe: (callback: (feedUrl: string) => void) => () => void
      }
      discovery: {
        search: (input: SearchPodcastsInput) => Promise<IpcResult<DiscoverSearchResult>>
      }
      episode: {
        listByPodcast: (input: ListEpisodesInput) => Promise<IpcResult<EpisodeListPage>>
        getById: (input: GetEpisodeInput) => Promise<IpcResult<Episode>>
        markAllPlayed: (input: MarkAllPlayedInput) => Promise<IpcResult<{ updated: number }>>
        markPlayed: (input: MarkPlayedInput) => Promise<IpcResult<{ changed: boolean }>>
        getAdjacent: (
          input: GetAdjacentInput
        ) => Promise<IpcResult<{ previous: Episode | null; next: Episode | null }>>
        getChapters: (input: GetChaptersInput) => Promise<IpcResult<Chapter[]>>
        search: (input: SearchEpisodesInput) => Promise<IpcResult<EpisodeSearchHit[]>>
        onChanged: (callback: (payload: { podcastId: string }) => void) => () => void
      }
      playback: {
        updateProgress: (input: UpdateProgressInput) => Promise<IpcResult<void>>
        getLastSession: () => Promise<IpcResult<PlaybackSession | null>>
        getRegisteredShortcuts: () => Promise<IpcResult<RegisteredShortcuts>>
        onCommand: (callback: (command: PlaybackCommand) => void) => () => void
        onDeepLinkPlay: (callback: (episodeId: string) => void) => () => void
      }
      queue: {
        save: (input: SaveQueueInput) => Promise<IpcResult<PlaybackQueue>>
        load: () => Promise<IpcResult<{ queue: PlaybackQueue; episodes: Episode[] } | null>>
      }
      mediaSession: {
        update: (input: MediaSessionUpdateInput) => Promise<IpcResult<void>>
      }
      shortcuts: {
        getConfig: () => Promise<IpcResult<ShortcutConfig>>
        set: (input: ShortcutSetInput) => Promise<IpcResult<ShortcutSetResult>>
        onApplied: (
          callback: (result: ShortcutSetResult & { command: PlaybackCommand }) => void
        ) => () => void
      }
      download: {
        enqueue: (input: EnqueueDownloadInput) => Promise<IpcResult<DownloadTask>>
        enqueueMany: (
          input: EnqueueManyDownloadInput
        ) => Promise<IpcResult<{ enqueued: number; skipped: number }>>
        list: () => Promise<IpcResult<DownloadTask[]>>
        history: (
          input: DownloadHistoryInput
        ) => Promise<IpcResult<{ items: DownloadTask[]; total: number }>>
        getDir: () => Promise<IpcResult<string>>
        pause: (input: DownloadTaskIdInput) => Promise<IpcResult<void>>
        resume: (input: DownloadTaskIdInput) => Promise<IpcResult<void>>
        cancel: (input: DownloadTaskIdInput) => Promise<IpcResult<void>>
        verifyLocal: (
          input: VerifyLocalInput
        ) => Promise<IpcResult<{ exists: boolean; episode: Episode }>>
        onProgress: (callback: (payload: DownloadProgressPayload) => void) => () => void
      }
      settings: {
        get: () => Promise<IpcResult<AppSettings>>
        set: (input: SetSettingInput) => Promise<IpcResult<void>>
        chooseDirectory: () => Promise<IpcResult<string | null>>
        openDirectory: () => Promise<IpcResult<void>>
      }
      dataPortability: {
        export: () => Promise<IpcResult<{ filePath: string } | null>>
        previewImport: () => Promise<IpcResult<{ filePath: string; preview: ImportPreview } | null>>
        import: (input: ImportBackupInput) => Promise<IpcResult<ImportPreview>>
      }
      window: {
        minimize: () => Promise<IpcResult<void>>
        maximize: () => Promise<IpcResult<void>>
        close: () => Promise<IpcResult<void>>
        isMaximized: () => Promise<IpcResult<boolean>>
      }
      playlist: {
        create: (input: CreatePlaylistInput) => Promise<IpcResult<Playlist>>
        list: () => Promise<IpcResult<Playlist[]>>
        rename: (input: RenamePlaylistInput) => Promise<IpcResult<void>>
        delete: (input: PlaylistIdInput) => Promise<IpcResult<void>>
        addItem: (input: PlaylistItemInput) => Promise<IpcResult<void>>
        removeItem: (input: PlaylistItemInput) => Promise<IpcResult<void>>
        listItems: (input: PlaylistIdInput) => Promise<IpcResult<PlaylistItem[]>>
        reorder: (input: ReorderPlaylistInput) => Promise<IpcResult<void>>
      }
      note: {
        create: (input: CreateNoteInput) => Promise<IpcResult<Note>>
        listByEpisode: (input: EpisodeIdInput) => Promise<IpcResult<Note[]>>
        listAll: () => Promise<IpcResult<Note[]>>
        delete: (input: NoteIdInput) => Promise<IpcResult<void>>
        export: () => Promise<IpcResult<{ filePath: string } | null>>
      }
      app: {
        getInfo: () => Promise<IpcResult<AppInfo>>
      }
      update: {
        check: () => Promise<IpcResult<void>>
        download: () => Promise<IpcResult<void>>
        install: () => Promise<IpcResult<void>>
        getStatus: () => Promise<IpcResult<UpdateStatus>>
        onStatus: (callback: (status: UpdateStatus) => void) => () => void
      }
      storage: {
        usage: () => Promise<IpcResult<StorageUsage>>
        cleanupPreview: () => Promise<IpcResult<CleanupPreview>>
        cleanupRun: () => Promise<IpcResult<CleanupResult>>
      }
      cleanup: {
        clearCache: () => Promise<IpcResult<void>>
        clearAllData: () => Promise<IpcResult<void>>
      }
      diagnostics: {
        export: () => Promise<IpcResult<{ filePath: string } | null>>
      }
      files: {
        getPathForFile: (file: File) => string
      }
      clipboard: {
        writeText: (text: string) => Promise<IpcResult<void>>
        readText: () => Promise<IpcResult<string>>
      }
    }
  }
}

export {}
