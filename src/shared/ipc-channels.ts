export const IPC_CHANNELS = {
  subscription: {
    add: 'subscription:add',
    list: 'subscription:list',
    remove: 'subscription:remove',
    refresh: 'subscription:refresh',
    refreshAll: 'subscription:refresh-all',
    setPaused: 'subscription:set-paused',
    importOpml: 'subscription:import-opml',
    importOpmlPath: 'subscription:import-opml-path',
    previewOpml: 'subscription:preview-opml',
    previewOpmlPath: 'subscription:preview-opml-path',
    importOpmlItems: 'subscription:import-opml-items',
    exportOpml: 'subscription:export-opml',
    listFolders: 'subscription:list-folders',
    createFolder: 'subscription:create-folder',
    renameFolder: 'subscription:rename-folder',
    deleteFolder: 'subscription:delete-folder',
    setPodcastFolder: 'subscription:set-podcast-folder',
    setAutoDownloadPolicy: 'subscription:set-auto-download-policy',
    changed: 'subscription:changed',
    /** Main → renderer: deep link wants to subscribe to a feed. */
    deepLinkSubscribe: 'subscription:deep-link-subscribe'
  },
  discovery: {
    /** Renderer → main: search the podcast directory. */
    search: 'discovery:search'
  },
  episode: {
    listByPodcast: 'episode:list-by-podcast',
    getById: 'episode:get-by-id',
    markAllPlayed: 'episode:mark-all-played',
    markPlayed: 'episode:mark-played',
    getAdjacent: 'episode:get-adjacent',
    getChapters: 'episode:get-chapters',
    search: 'episode:search',
    changed: 'episode:changed'
  },
  playback: {
    updateProgress: 'playback:update-progress',
    getLastSession: 'playback:get-last-session',
    /** Main → renderer: global shortcut / media key pressed. */
    command: 'playback:command',
    getRegisteredShortcuts: 'playback:get-registered-shortcuts',
    /** Main → renderer: deep link wants to play an episode. */
    deepLinkPlay: 'playback:deep-link-play'
  },
  queue: {
    /** Renderer → main: persist the current playback queue. */
    save: 'queue:save',
    /** Renderer → main: load the persisted playback queue. */
    load: 'queue:load'
  },
  mediaSession: {
    /** Renderer → main: current playback state/metadata for the OS media session. */
    update: 'media-session:update'
  },
  shortcuts: {
    /** Renderer → main: current shortcut configuration (defaults + custom overrides). */
    getConfig: 'shortcuts:get-config',
    /** Renderer → main: save a custom binding for one command; re-registers. */
    set: 'shortcuts:set',
    /** Main → renderer: a shortcut (re)registration result for display. */
    applied: 'shortcuts:applied'
  },
  download: {
    enqueue: 'download:enqueue',
    enqueueMany: 'download:enqueue-many',
    list: 'download:list',
    history: 'download:history',
    getDir: 'download:get-dir',
    pause: 'download:pause',
    resume: 'download:resume',
    cancel: 'download:cancel',
    verifyLocal: 'download:verify-local',
    progress: 'download:progress'
  },
  settings: {
    get: 'settings:get',
    set: 'settings:set',
    chooseDirectory: 'settings:choose-directory',
    openDirectory: 'settings:open-directory'
  },
  dataPortability: {
    export: 'data-portability:export',
    previewImport: 'data-portability:preview-import',
    import: 'data-portability:import'
  },
  window: {
    minimize: 'window:minimize',
    maximize: 'window:maximize',
    close: 'window:close',
    isMaximized: 'window:is-maximized',
    maximizedChanged: 'window:maximized-changed'
  },
  app: {
    /** App metadata for the About page (version, homepage, etc.). */
    getInfo: 'app:get-info'
  },
  update: {
    /** Renderer → main: check for an update now (manual). */
    check: 'update:check',
    /** Renderer → main: download an available update. */
    download: 'update:download',
    /** Renderer → main: quit + install a downloaded update. */
    install: 'update:install',
    /** Renderer → main: current update status snapshot. */
    getStatus: 'update:get-status',
    /** Main → renderer: update lifecycle state changed. */
    status: 'update:status'
  },
  playlist: {
    create: 'playlist:create',
    list: 'playlist:list',
    rename: 'playlist:rename',
    delete: 'playlist:delete',
    addItem: 'playlist:add-item',
    removeItem: 'playlist:remove-item',
    listItems: 'playlist:list-items',
    reorder: 'playlist:reorder'
  },
  note: {
    create: 'note:create',
    listByEpisode: 'note:list-by-episode',
    listAll: 'note:list-all',
    delete: 'note:delete',
    export: 'note:export'
  },
  storage: {
    /** Per-podcast download size usage. */
    usage: 'storage:usage',
    /** Retention cleanup preview (no side effects). */
    cleanupPreview: 'storage:cleanup-preview',
    /** Execute the retention cleanup. */
    cleanupRun: 'storage:cleanup-run'
  },
  cleanup: {
    /** Clear browser caches / temp files only. */
    clearCache: 'cleanup:clear-cache',
    /** Wipe database, downloads, settings, caches, then relaunch. */
    clearAllData: 'cleanup:clear-all-data'
  },
  diagnostics: {
    /** Export a diagnostic report (logs + environment) via save dialog. */
    export: 'diagnostics:export'
  },
  clipboard: {
    writeText: 'clipboard:write-text',
    readText: 'clipboard:read-text'
  }
} as const
