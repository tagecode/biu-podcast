import type { DiscoverSearchResult } from '@shared/ipc-contract'
import type { AutoDownloadPolicy, Folder, IpcResult, Podcast } from '@shared/types'

export async function listSubscriptions(): Promise<Podcast[]> {
  const result = await window.api.subscription.list()
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

export async function addSubscription(feedUrl: string): Promise<Podcast> {
  const result = await window.api.subscription.add({ feedUrl })
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

export async function refreshSubscription(podcastId: string): Promise<void> {
  const result = await window.api.subscription.refresh({ podcastId })
  if (!result.ok) {
    const error = new Error(result.error.message) as Error & { code: string }
    error.code = result.error.code
    throw error
  }
}

export async function refreshAllSubscriptions(): Promise<
  Array<{ podcastId: string; addedCount: number }>
> {
  const result = await window.api.subscription.refreshAll()
  if (!result.ok) {
    const error = new Error(result.error.message) as Error & { code: string }
    error.code = result.error.code
    throw error
  }
  return result.data
}

export async function setSubscriptionPaused(podcastId: string, paused: boolean): Promise<void> {
  const result = await window.api.subscription.setPaused({ podcastId, paused })
  if (!result.ok) throw new Error(result.error.message)
}

export async function removeSubscription(podcastId: string, deleteData = false): Promise<void> {
  const result = await window.api.subscription.remove({ podcastId, deleteData })
  if (!result.ok) throw new Error(result.error.message)
}

export async function listFolders(): Promise<Folder[]> {
  const result = await window.api.subscription.listFolders()
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

export async function createFolder(name: string): Promise<Folder> {
  const result = await window.api.subscription.createFolder({ name })
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

export async function renameFolder(folderId: string, name: string): Promise<Folder> {
  const result = await window.api.subscription.renameFolder({ folderId, name })
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

export async function deleteFolder(folderId: string): Promise<void> {
  const result = await window.api.subscription.deleteFolder({ folderId })
  if (!result.ok) throw new Error(result.error.message)
}

export async function setPodcastFolder(podcastId: string, folderId: string | null): Promise<void> {
  const result = await window.api.subscription.setPodcastFolder({ podcastId, folderId })
  if (!result.ok) throw new Error(result.error.message)
}

export async function setAutoDownloadPolicy(
  podcastId: string,
  policy: AutoDownloadPolicy | null
): Promise<void> {
  const result = await window.api.subscription.setAutoDownloadPolicy({ podcastId, policy })
  if (!result.ok) throw new Error(result.error.message)
}

export function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

export async function searchPodcasts(
  query: string,
  limit = 25,
  country = 'CN'
): Promise<DiscoverSearchResult> {
  return unwrap(await window.api.discovery.search({ query, limit, country }))
}
