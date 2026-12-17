import { integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const folders = sqliteTable(
  'folders',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    createdAt: integer('created_at').notNull()
  },
  (table) => [uniqueIndex('folders_name_unique').on(table.name)]
)

export const podcasts = sqliteTable('podcasts', {
  id: text('id').primaryKey(),
  feedUrl: text('feed_url').notNull().unique(),
  title: text('title').notNull(),
  description: text('description'),
  coverUrl: text('cover_url'),
  author: text('author'),
  language: text('language'),
  isPaused: integer('is_paused', { mode: 'boolean' }).notNull().default(false),
  unsubscribedAt: integer('unsubscribed_at'),
  subscribedAt: integer('subscribed_at').notNull(),
  lastFetchedAt: integer('last_fetched_at'),
  lastFetchStatus: text('last_fetch_status'),
  folderId: text('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  autoDownloadPolicy: text('auto_download_policy')
})

export const episodes = sqliteTable('episodes', {
  id: text('id').primaryKey(),
  podcastId: text('podcast_id')
    .notNull()
    .references(() => podcasts.id, { onDelete: 'cascade' }),
  guid: text('guid'),
  title: text('title').notNull(),
  descriptionHtml: text('description_html'),
  publishedAt: integer('published_at').notNull(),
  audioUrl: text('audio_url').notNull(),
  durationSec: integer('duration_sec'),
  fileSizeBytes: integer('file_size_bytes'),
  isPlayed: integer('is_played', { mode: 'boolean' }).notNull().default(false),
  playbackPositionSec: real('playback_position_sec').notNull().default(0),
  isDownloaded: integer('is_downloaded', { mode: 'boolean' }).notNull().default(false),
  localFilePath: text('local_file_path'),
  downloadStatus: text('download_status'),
  downloadedAt: integer('downloaded_at'),
  chaptersUrl: text('chapters_url'),
  link: text('link')
})

export const downloadTasks = sqliteTable('download_tasks', {
  id: text('id').primaryKey(),
  episodeId: text('episode_id')
    .notNull()
    .references(() => episodes.id, { onDelete: 'cascade' }),
  status: text('status').notNull(),
  progressBytes: integer('progress_bytes').notNull().default(0),
  totalBytes: integer('total_bytes'),
  retryCount: integer('retry_count').notNull().default(0),
  updatedAt: integer('updated_at').notNull()
})

export const playlists = sqliteTable('playlists', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull()
})

export const playlistItems = sqliteTable('playlist_items', {
  id: text('id').primaryKey(),
  playlistId: text('playlist_id')
    .notNull()
    .references(() => playlists.id, { onDelete: 'cascade' }),
  episodeId: text('episode_id')
    .notNull()
    .references(() => episodes.id, { onDelete: 'cascade' }),
  sortOrder: integer('sort_order').notNull().default(0),
  addedAt: integer('added_at').notNull()
})

export const notes = sqliteTable('notes', {
  id: text('id').primaryKey(),
  episodeId: text('episode_id')
    .notNull()
    .references(() => episodes.id, { onDelete: 'cascade' }),
  timestampSec: integer('timestamp_sec').notNull(),
  content: text('content').notNull(),
  createdAt: integer('created_at').notNull()
})

/**
 * Persisted playback queue — the "current playing sequence" survives app
 * restarts (PRD §5.2「播放队列持久化」). Single row: id = 'current' always.
 * episode_ids preserves the queue order; current_episode_id is the index of
 * the currently-playing episode (may be null when only a queue exists).
 */
export const playbackQueue = sqliteTable('playback_queue', {
  id: text('id').primaryKey(),
  episodeIds: text('episode_ids').notNull(),
  mode: text('mode').notNull(),
  currentEpisodeId: text('current_episode_id'),
  updatedAt: integer('updated_at').notNull()
})
