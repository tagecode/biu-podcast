import { AlertCircle, Check, Plus, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import type { DiscoveredPodcast } from '@shared/ipc-contract'

import { searchPodcasts } from '../api'

interface DiscoverDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubscribe: (feedUrl: string) => Promise<void>
}

type SearchStatus = 'idle' | 'loading' | 'error' | 'done'

function DiscoverCover({ item }: { item: DiscoveredPodcast }): React.JSX.Element {
  const [failed, setFailed] = useState(false)
  if (!item.coverUrl || failed) {
    return (
      <div className="flex size-14 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-amber-100 to-line text-lg font-semibold text-muted">
        {item.title.trim().charAt(0) || '?'}
      </div>
    )
  }
  return (
    <img
      src={item.coverUrl}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="size-14 shrink-0 rounded-md object-cover"
    />
  )
}

export function DiscoverDialog({
  open,
  onOpenChange,
  onSubscribe
}: DiscoverDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<DiscoveredPodcast[]>([])
  const [status, setStatus] = useState<SearchStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [pendingFeedUrl, setPendingFeedUrl] = useState<string | null>(null)
  const [subscribedUrls, setSubscribedUrls] = useState<Set<string>>(() => new Set())
  const requestId = useRef(0)

  const reset = (): void => {
    requestId.current += 1
    setQuery('')
    setItems([])
    setStatus('idle')
    setError(null)
    setPendingFeedUrl(null)
    setSubscribedUrls(new Set())
  }

  const handleOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen) reset()
    onOpenChange(nextOpen)
  }

  const handleSearch = async (): Promise<void> => {
    const keyword = query.trim()
    if (!keyword) return

    const id = requestId.current + 1
    requestId.current = id
    setStatus('loading')
    setError(null)
    try {
      const country = i18n.language?.startsWith('zh') ? 'CN' : 'US'
      const result = await searchPodcasts(keyword, 25, country)
      if (requestId.current !== id) return
      setItems(result.items)
      setStatus('done')
    } catch (searchError) {
      if (requestId.current !== id) return
      setItems([])
      setError(
        searchError instanceof Error ? searchError.message : t('subscription.discoverLoadFailed')
      )
      setStatus('error')
    }
  }

  const handleSubscribe = async (item: DiscoveredPodcast): Promise<void> => {
    if (pendingFeedUrl || item.subscribed || subscribedUrls.has(item.feedUrl)) return
    setPendingFeedUrl(item.feedUrl)
    setError(null)
    try {
      await onSubscribe(item.feedUrl)
      setSubscribedUrls((previous) => {
        const next = new Set(previous)
        next.add(item.feedUrl)
        return next
      })
    } catch (subscribeError) {
      setError(
        subscribeError instanceof Error
          ? subscribeError.message
          : t('subscription.discoverSubscribeFailed')
      )
    } finally {
      setPendingFeedUrl(null)
    }
  }

  const isSubscribed = (item: DiscoveredPodcast): boolean =>
    item.subscribed || subscribedUrls.has(item.feedUrl)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('subscription.discoverTitle')}</DialogTitle>
          <DialogDescription>{t('subscription.discoverHint')}</DialogDescription>
        </DialogHeader>

        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void handleSearch()
          }}
        >
          <Input
            autoFocus
            value={query}
            placeholder={t('subscription.discoverPlaceholder')}
            aria-label={t('subscription.discoverPlaceholder')}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button type="submit" disabled={status === 'loading' || !query.trim()}>
            <Search className="size-4" />
            {status === 'loading'
              ? t('subscription.discoverSearching')
              : t('subscription.discoverSearch')}
          </Button>
        </form>

        {error && status !== 'error' ? (
          <p className="flex items-start gap-1 text-xs text-danger" role="alert">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            {error}
          </p>
        ) : null}

        <div className="max-h-[55vh] min-h-[14rem] overflow-y-auto pr-1">
          {status === 'idle' ? (
            <p className="py-12 text-center text-sm text-muted">
              {t('subscription.discoverStart')}
            </p>
          ) : status === 'loading' ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-20 rounded-lg" />
              ))}
            </div>
          ) : status === 'error' ? (
            <div className="py-12 text-center text-sm text-muted" role="alert">
              {error ?? t('subscription.discoverLoadFailed')}
            </div>
          ) : items.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted">
              {t('subscription.discoverEmpty')}
            </p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const subscribed = isSubscribed(item)
                return (
                  <li
                    key={item.feedUrl}
                    className="flex items-center gap-3 rounded-lg border border-line p-3"
                  >
                    <DiscoverCover item={item} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                      <p className="truncate text-xs text-muted">
                        {[item.author, item.genre].filter(Boolean).join(' · ') || '\u00a0'}
                      </p>
                      {item.episodeCount !== null && item.episodeCount > 0 ? (
                        <p className="text-xs text-muted">
                          {t('subscription.discoverEpisodeCount', { count: item.episodeCount })}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      variant={subscribed ? 'secondary' : 'default'}
                      disabled={subscribed || pendingFeedUrl !== null}
                      onClick={() => void handleSubscribe(item)}
                    >
                      {subscribed ? (
                        <>
                          <Check className="size-4" />
                          {t('subscription.discoverSubscribed')}
                        </>
                      ) : (
                        <>
                          <Plus className="size-4" />
                          {t('subscription.discoverSubscribe')}
                        </>
                      )}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <DialogFooter className="items-center justify-between sm:justify-between">
          <p className="text-left text-xs text-muted">{t('subscription.discoverSource')}</p>
          <Button variant="secondary" onClick={() => handleOpenChange(false)}>
            {t('common.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
