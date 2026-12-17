export type FetchStatus =
  'ok' | 'timeout' | 'parse_error' | 'invalid_xml' | 'not_found' | 'network_error'

export type DownloadTaskStatus = 'queued' | 'downloading' | 'paused' | 'completed' | 'failed'

/** Auto-download policy for newly discovered episodes after a feed refresh. */
export type AutoDownloadPolicy = 'off' | 'latest-1' | 'latest-3' | 'latest-5'

/** Playback queue mode (also used for the persisted queue). */
export type QueueMode = 'list' | 'repeat-one' | 'shuffle'

export interface Podcast {
  id: string
  feedUrl: string
  title: string
  description: string | null
  coverUrl: string | null
  author: string | null
  language: string | null
  isPaused: boolean
  subscribedAt: number
  lastFetchedAt: number | null
  lastFetchStatus: FetchStatus | null
  /** Absolute path of a cached cover file, if one exists on disk. */
  coverLocalPath?: string | null
  unreadCount?: number
  /** Number of episodes marked as played (dynamically computed with unreadCount). */
  playedCount?: number
  /** Local folder id; null/undefined means uncategorized. */
  folderId?: string | null
  /** Resolved folder name for display. */
  folderName?: string | null
  /** Per-podcast auto-download override; null/undefined = follow the global default. */
  autoDownloadPolicy?: AutoDownloadPolicy | null
}

export interface Folder {
  id: string
  name: string
  createdAt: number
}

/** Local episode search hit (title/description, no remote catalog). */
export interface EpisodeSearchHit {
  episode: Episode
  podcastTitle: string
}

export interface Episode {
  id: string
  podcastId: string
  title: string
  descriptionHtml: string | null
  publishedAt: number
  audioUrl: string
  durationSec: number | null
  fileSizeBytes: number | null
  isPlayed: boolean
  playbackPositionSec: number
  isDownloaded: boolean
  localFilePath: string | null
  downloadStatus: DownloadTaskStatus | null
  downloadedAt: number | null
  guid?: string | null
  /** URL of the chapters JSON (podcast:chapters / psc:chapters), if any. */
  chaptersUrl?: string | null
  /** Permalink to the episode page (RSS item <link>), if provided. */
  link?: string | null
  /** Parsed chapters for this episode, if the feed provided them. */
  chapters?: Chapter[] | null
}

export interface DownloadTask {
  id: string
  episodeId: string
  status: DownloadTaskStatus
  progressBytes: number
  totalBytes: number | null
  retryCount: number
  updatedAt: number
  episodeTitle?: string
  podcastTitle?: string
}

export interface Playlist {
  id: string
  name: string
  createdAt: number
  /** Episode count (computed on list). */
  itemCount?: number
}

export interface PlaylistItem {
  id: string
  playlistId: string
  episodeId: string
  sortOrder: number
  addedAt: number
  episodeTitle?: string
  podcastTitle?: string
}

export interface Note {
  id: string
  episodeId: string
  timestampSec: number
  content: string
  createdAt: number
  episodeTitle?: string
}

export interface ParsedFeedEpisode {
  title: string
  descriptionHtml: string | null
  publishedAt: number
  audioUrl: string
  durationSec: number | null
  fileSizeBytes: number | null
  guid: string | null
  /** URL of a chapters JSON file (podcast:chapters / psc:chapters), if any. */
  chaptersUrl?: string | null
  /** Permalink to the episode page (RSS item <link>), if provided. */
  link?: string | null
}

/** A chapter from a podcast:chapters JSON file (startTime in seconds). */
export interface Chapter {
  startTime: number
  title: string
}

export interface ParsedFeed {
  title: string
  description: string | null
  coverUrl: string | null
  author: string | null
  language: string | null
  episodes: ParsedFeedEpisode[]
}

export interface IpcError {
  code: string
  message: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export interface AppSettings {
  downloadPath: string | null
  resumeOnLaunch: boolean
  lastEpisodeId: string | null
  lastPodcastId: string | null
  lastPositionSec: number
  /** Auto-refresh interval in minutes; null/0 = manual. */
  autoRefreshMinutes: number | null
  /** Default playback rate (1.0 = normal). */
  playbackRate: number
  /** Open the full player by default when playback starts. */
  openFullPlayerDefault: boolean
  /** System notifications for new episodes / download completion. */
  notificationsEnabled: boolean
  /** Closing the window keeps the app running in the system tray. */
  closeToTray: boolean
  /** Theme preference: follow system / force light / force dark. */
  theme: 'system' | 'light' | 'dark'
  /** UI font scale as a percentage (90 / 100 / 110 / 120). */
  fontScale: 90 | 100 | 110 | 120
  /** UI language: follow system / force Chinese / force English. */
  language: 'system' | 'zh' | 'en'
  /**
   * Auto-cleanup retention in days. Downloaded + played episodes older than
   * this get their file removed (null = disabled).
   */
  cleanupRetentionDays: number | null
  /** Write diagnostic logs to userData/logs (toggleable). */
  loggingEnabled: boolean
  /**
   * Minimum free disk space (MB) required before a download is accepted.
   * When the download volume has less free space, enqueue is refused.
   */
  freeSpaceThresholdMB: number
  /**
   * Custom global-shortcut bindings per playback command (accelerator strings).
   * Commands absent from this map fall back to their default accelerator.
   */
  shortcutBindings: Partial<Record<'toggle' | 'next' | 'previous', string>>
  /** Launch the app automatically at OS login. */
  autoLaunchEnabled: boolean
  /** Global auto-download policy for newly discovered episodes. */
  autoDownloadPolicy: AutoDownloadPolicy
  /** Maximum number of concurrent downloads (1–5). */
  downloadConcurrency: number
}

export interface PlaybackSession {
  episode: Episode
  podcast: Podcast
  positionSec: number
}

/** Persisted playback queue (survives app restart). */
export interface PlaybackQueue {
  /** Episode ids in queue order. */
  episodeIds: string[]
  mode: QueueMode
  /** Currently-playing episode id, if the queue has a current track. */
  currentEpisodeId: string | null
}

export type AppRoute = 'subscriptions' | 'detail' | 'player' | 'settings'
