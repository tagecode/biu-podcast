import { z } from 'zod'

export { IPC_CHANNELS } from './ipc-channels'

export const AddSubscriptionInputSchema = z.object({
  feedUrl: z.string().trim().min(1, '请输入 RSS Feed 地址').url('请输入有效的 URL 地址')
})

export const RemoveSubscriptionInputSchema = z.object({
  podcastId: z.string().min(1),
  deleteData: z.boolean().default(false)
})

export const RefreshSubscriptionInputSchema = z.object({
  podcastId: z.string().min(1)
})

export const SetPausedInputSchema = z.object({
  podcastId: z.string().min(1),
  paused: z.boolean()
})

/** Search the podcast directory (iTunes Search API, no account/key required). */
export const SearchPodcastsInputSchema = z.object({
  query: z.string().trim().min(1).max(100),
  limit: z.number().int().min(1).max(50).optional().default(25),
  /** iTunes storefront country; the renderer picks it from the UI language. */
  country: z
    .string()
    .regex(/^[A-Z]{2}$/, '国家代码必须是两个大写字母')
    .optional()
    .default('CN')
})
export type SearchPodcastsInput = z.input<typeof SearchPodcastsInputSchema>

/** One podcast returned by the directory search. */
export interface DiscoveredPodcast {
  /** iTunes collection id, useful for future link resolution. */
  appleId: number
  title: string
  author: string | null
  coverUrl: string | null
  feedUrl: string
  episodeCount: number | null
  genre: string | null
  /** true when the normalized feed URL is already subscribed locally. */
  subscribed: boolean
}

export interface DiscoverSearchResult {
  query: string
  items: DiscoveredPodcast[]
}

/** No payload — dialog-based OPML import/export. */
export const OpmlActionInputSchema = z.object({})

/** Import OPML from a known file path (drag-and-drop). */
export const ImportOpmlPathInputSchema = z.object({
  filePath: z.string().min(1).max(4096)
})
export type ImportOpmlPathInput = z.infer<typeof ImportOpmlPathInputSchema>

export const OpmlPreviewItemSchema = z.object({
  title: z.string().max(200),
  feedUrl: z.string().trim().min(1).max(2048),
  folderName: z.string().min(1).max(80).nullable()
})
export type OpmlPreviewItem = z.infer<typeof OpmlPreviewItemSchema>

export const OpmlPreviewResultSchema = z.object({
  filePath: z.string().min(1),
  items: z.array(OpmlPreviewItemSchema).max(2000)
})
export type OpmlPreviewResult = z.infer<typeof OpmlPreviewResultSchema>

export const ImportOpmlItemsInputSchema = z.object({
  items: z.array(OpmlPreviewItemSchema).min(1).max(2000)
})
export type ImportOpmlItemsInput = z.infer<typeof ImportOpmlItemsInputSchema>

export const CreateFolderInputSchema = z.object({
  name: z.string().trim().min(1).max(80)
})
export type CreateFolderInput = z.infer<typeof CreateFolderInputSchema>

export const RenameFolderInputSchema = z.object({
  folderId: z.string().min(1),
  name: z.string().trim().min(1).max(80)
})
export type RenameFolderInput = z.infer<typeof RenameFolderInputSchema>

export const DeleteFolderInputSchema = z.object({
  folderId: z.string().min(1)
})
export type DeleteFolderInput = z.infer<typeof DeleteFolderInputSchema>

export const SetPodcastFolderInputSchema = z.object({
  podcastId: z.string().min(1),
  folderId: z.string().min(1).nullable()
})
export type SetPodcastFolderInput = z.infer<typeof SetPodcastFolderInputSchema>

export const ClipboardWriteInputSchema = z.object({
  text: z.string().min(1).max(100_000)
})
export type ClipboardWriteInput = z.infer<typeof ClipboardWriteInputSchema>

export const ContextMenuItemSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(80),
  enabled: z.boolean().optional().default(true),
  danger: z.boolean().optional().default(false)
})
export const ShowContextMenuInputSchema = z.object({
  items: z.array(ContextMenuItemSchema).min(1).max(24),
  x: z.number().int().optional(),
  y: z.number().int().optional()
})
export type ContextMenuItem = z.input<typeof ContextMenuItemSchema>
export type ShowContextMenuInput = z.input<typeof ShowContextMenuInputSchema>

/** Result of an OPML import. */
export interface OpmlImportResult {
  filePath: string
  added: number
  skipped: number
  failed: Array<{ title: string; error: string }>
}

export const ListEpisodesInputSchema = z.object({
  podcastId: z.string().min(1),
  offset: z.number().int().min(0).optional().default(0),
  limit: z.number().int().min(1).max(100).optional().default(50)
})

export const MarkAllPlayedInputSchema = z.object({
  podcastId: z.string().min(1)
})

export const MarkPlayedInputSchema = z.object({
  episodeId: z.string().min(1)
})

export const GetEpisodeInputSchema = z.object({
  episodeId: z.string().min(1)
})

/** No payload beyond the episode id — reuses EpisodeIdInputSchema shape. */
export const GetChaptersInputSchema = z.object({
  episodeId: z.string().min(1)
})
export type GetChaptersInput = z.infer<typeof GetChaptersInputSchema>

export const SearchEpisodesInputSchema = z.object({
  query: z.string().trim().min(1).max(200),
  downloadedOnly: z.boolean().optional().default(false),
  limit: z.number().int().min(1).max(50).optional().default(50)
})
export type SearchEpisodesInput = z.input<typeof SearchEpisodesInputSchema>

export const UpdateProgressInputSchema = z.object({
  episodeId: z.string().min(1),
  positionSec: z.number().min(0)
})

export const EnqueueDownloadInputSchema = z.object({
  episodeId: z.string().min(1)
})

export const EnqueueManyDownloadInputSchema = z.object({
  episodeIds: z.array(z.string().min(1)).min(1).max(5000)
})
export type EnqueueManyDownloadInput = z.infer<typeof EnqueueManyDownloadInputSchema>

export const VerifyLocalInputSchema = z.object({
  episodeId: z.string().min(1)
})

export const DownloadHistoryInputSchema = z.object({
  offset: z.number().int().min(0).optional().default(0),
  limit: z.number().int().min(1).max(100).optional().default(50)
})

export type DownloadHistoryInput = z.infer<typeof DownloadHistoryInputSchema>

export type AddSubscriptionInput = z.infer<typeof AddSubscriptionInputSchema>
export type RemoveSubscriptionInput = z.infer<typeof RemoveSubscriptionInputSchema>
export type RefreshSubscriptionInput = z.infer<typeof RefreshSubscriptionInputSchema>
export type SetPausedInput = z.infer<typeof SetPausedInputSchema>
export type OpmlActionInput = z.infer<typeof OpmlActionInputSchema>
export type ListEpisodesInput = z.infer<typeof ListEpisodesInputSchema>
export type MarkAllPlayedInput = z.infer<typeof MarkAllPlayedInputSchema>
export type MarkPlayedInput = z.infer<typeof MarkPlayedInputSchema>
export type GetEpisodeInput = z.infer<typeof GetEpisodeInputSchema>
export type UpdateProgressInput = z.infer<typeof UpdateProgressInputSchema>
export const DownloadTaskIdInputSchema = z.object({
  taskId: z.string().min(1)
})

export const GetAdjacentInputSchema = z.object({
  episodeId: z.string().min(1)
})

export const ImportBackupInputSchema = z.object({
  filePath: z.string().min(1),
  strategy: z.enum(['skip', 'overwrite']).default('skip')
})

export type DownloadTaskIdInput = z.infer<typeof DownloadTaskIdInputSchema>
export type GetAdjacentInput = z.infer<typeof GetAdjacentInputSchema>
export type EnqueueDownloadInput = z.infer<typeof EnqueueDownloadInputSchema>
export type VerifyLocalInput = z.infer<typeof VerifyLocalInputSchema>
export type ImportBackupInput = z.infer<typeof ImportBackupInputSchema>

/** Window controls from the custom title bar (no payload needed). */
export const WindowActionInputSchema = z.object({})
export type WindowActionInput = z.infer<typeof WindowActionInputSchema>

export const SetSettingInputSchema = z.object({
  key: z.enum([
    'autoRefreshMinutes',
    'playbackRate',
    'openFullPlayerDefault',
    'notificationsEnabled',
    'downloadPath',
    'closeToTray',
    'theme',
    'fontScale',
    'language',
    'cleanupRetentionDays',
    'loggingEnabled',
    'freeSpaceThresholdMB',
    'autoLaunchEnabled'
  ]),
  value: z.union([z.number().nullable(), z.string(), z.boolean()])
})
export type SetSettingInput = z.infer<typeof SetSettingInputSchema>

/** Persist the current playback queue (order + mode + current episode). */
export const SaveQueueInputSchema = z.object({
  episodeIds: z.array(z.string()).max(2000),
  mode: z.enum(['list', 'repeat-one', 'shuffle']),
  currentEpisodeId: z.string().min(1).nullable()
})
export type SaveQueueInput = z.infer<typeof SaveQueueInputSchema>

/** No payload — dialog-based directory picker. */
export const ChooseDirectoryInputSchema = z.object({})
export type ChooseDirectoryInput = z.infer<typeof ChooseDirectoryInputSchema>

export const CreatePlaylistInputSchema = z.object({
  name: z.string().min(1).max(100)
})

export const RenamePlaylistInputSchema = z.object({
  playlistId: z.string().min(1),
  name: z.string().min(1).max(100)
})

export const PlaylistIdInputSchema = z.object({
  playlistId: z.string().min(1)
})

export const PlaylistItemInputSchema = z.object({
  playlistId: z.string().min(1),
  episodeId: z.string().min(1)
})

export const ReorderPlaylistInputSchema = z.object({
  playlistId: z.string().min(1),
  episodeIds: z.array(z.string()).max(1000)
})

export const CreateNoteInputSchema = z.object({
  episodeId: z.string().min(1),
  timestampSec: z.number().min(0),
  content: z.string().min(1).max(5000)
})

export const EpisodeIdInputSchema = z.object({
  episodeId: z.string().min(1)
})

export const NoteIdInputSchema = z.object({
  noteId: z.string().min(1)
})

export type CreatePlaylistInput = z.infer<typeof CreatePlaylistInputSchema>
export type RenamePlaylistInput = z.infer<typeof RenamePlaylistInputSchema>
export type PlaylistIdInput = z.infer<typeof PlaylistIdInputSchema>
export type PlaylistItemInput = z.infer<typeof PlaylistItemInputSchema>
export type ReorderPlaylistInput = z.infer<typeof ReorderPlaylistInputSchema>
export type CreateNoteInput = z.infer<typeof CreateNoteInputSchema>
export type EpisodeIdInput = z.infer<typeof EpisodeIdInputSchema>
export type NoteIdInput = z.infer<typeof NoteIdInputSchema>

/** Playback commands sent main→renderer (global shortcuts / media keys / media session). */
export type PlaybackCommand = 'toggle' | 'play' | 'pause' | 'next' | 'previous'

/** Commands configurable as global shortcuts (media-session play/pause not included). */
export type ShortcutCommand = 'toggle' | 'next' | 'previous'

/** Current playback state pushed renderer→main for the media session. */
export interface MediaSessionUpdate {
  /** Episode title. */
  title: string
  /** Podcast title (shown as the artist). */
  artist: string
  /** Cover art URL, if any. */
  artworkUrl?: string
  /** Episode duration in seconds, if known. */
  durationSec?: number
  /** Current position in seconds. */
  positionSec: number
  /** Playback state. */
  playing: boolean
}

export const MediaSessionUpdateSchema = z.object({
  title: z.string().min(1),
  artist: z.string().min(1),
  artworkUrl: z.string().optional(),
  durationSec: z.number().nonnegative().optional(),
  positionSec: z.number().nonnegative(),
  playing: z.boolean()
})
export type MediaSessionUpdateInput = z.infer<typeof MediaSessionUpdateSchema>

/** Accelerator candidates per command, tried in order until one registers. */
export type ShortcutBindings = Record<ShortcutCommand, string[]>

/** Result of (re)applying a shortcut binding. */
export interface ShortcutSetResult {
  /** Accelerator that actually registered, if any. */
  registered: string | null
  /** true when the chosen accelerator was already owned by another app. */
  taken?: boolean
}

/** Maps a playback command to the accelerator actually registered (for UI display). */
export type RegisteredShortcuts = Partial<Record<ShortcutCommand, string>>

/** Payload for saving a shortcut binding. */
export const ShortcutSetInputSchema = z.object({
  command: z.enum(['toggle', 'next', 'previous']),
  /** Accelerator to bind, or null to unset (fall back to defaults). */
  accelerator: z.string().min(1).max(64).nullable()
})
export type ShortcutSetInput = z.infer<typeof ShortcutSetInputSchema>

export interface ShortcutConfig {
  /** User override per command; commands without a user binding use defaults. */
  custom: Partial<Record<ShortcutCommand, string>>
  /** Default accelerator per command (for display before any override). */
  defaults: Record<ShortcutCommand, string>
}

/** App metadata surfaced for the About page. */
export interface AppInfo {
  name: string
  version: string
  /** Product name used for display (e.g. "博播"). */
  productName: string
  homepage: string
  /** true when packaged (installed), false in dev. */
  isPackaged: boolean
}

/** Update lifecycle phases surfaced to the settings UI. */
export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'disabled'

export interface UpdateStatus {
  phase: UpdatePhase
  version?: string
  percent?: number
  message?: string
}

/** No payload — update actions are stateful. */
export const UpdateActionInputSchema = z.object({})
export type UpdateActionInput = z.infer<typeof UpdateActionInputSchema>

/** Per-podcast download size usage. */
export interface PodcastStorageUsage {
  podcastId: string
  podcastTitle: string
  bytes: number
  downloadedCount: number
}

export interface StorageUsage {
  podcasts: PodcastStorageUsage[]
  totalBytes: number
}

export interface CleanupPreviewItem {
  episodeId: string
  podcastTitle: string
  episodeTitle: string
  bytes: number
}

export interface CleanupPreview {
  items: CleanupPreviewItem[]
  totalBytes: number
}

export interface CleanupResult {
  freedBytes: number
  removedCount: number
}

/** No payload — storage queries/actions are stateful. */
export const StorageActionInputSchema = z.object({})
export type StorageActionInput = z.infer<typeof StorageActionInputSchema>
