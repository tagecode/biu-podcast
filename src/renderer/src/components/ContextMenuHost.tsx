import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { registerContextMenuHost, type MenuRequest } from '@/lib/context-menu'
import { cn } from '@/lib/utils'

const MAX_MENU_HEIGHT = 420
const MENU_MARGIN = 8

export function ContextMenuHost(): React.JSX.Element | null {
  const { t } = useTranslation()
  const [request, setRequest] = useState<MenuRequest | null>(null)
  const requestRef = useRef<MenuRequest | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)

  const close = useCallback((id: string | null): void => {
    const current = requestRef.current
    requestRef.current = null
    setRequest(null)
    setPosition(null)
    current?.resolve(id)
  }, [])

  useEffect(() => {
    registerContextMenuHost({
      open: (next) => {
        requestRef.current?.resolve(null)
        requestRef.current = next
        setRequest(next)
        setPosition(null)
      }
    })
    return () => {
      registerContextMenuHost(null)
      const current = requestRef.current
      requestRef.current = null
      current?.resolve(null)
    }
  }, [])

  useEffect(() => {
    if (!request) return

    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      close(null)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close(null)
    }
    const onResize = (): void => close(null)
    const onScroll = (event: Event): void => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      close(null)
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    // Window capture runs before Radix's document-capture Escape handler, so the
    // dialog stays open when Escape only dismisses this menu.
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [request, close])

  useLayoutEffect(() => {
    if (!request) return
    const rect = menuRef.current?.getBoundingClientRect()
    const width = rect?.width ?? 0
    const height = rect?.height ?? 0
    const container = request.container
    if (container) {
      const bounds = container.getBoundingClientRect()
      const left = Math.max(
        MENU_MARGIN,
        Math.min(request.x - bounds.left, container.clientWidth - width - MENU_MARGIN)
      )
      const top = Math.max(
        MENU_MARGIN,
        Math.min(request.y - bounds.top, container.clientHeight - height - MENU_MARGIN)
      )
      setPosition({ left, top })
    } else {
      const left = Math.max(
        MENU_MARGIN,
        Math.min(request.x, window.innerWidth - width - MENU_MARGIN)
      )
      const top = Math.max(
        MENU_MARGIN,
        Math.min(request.y, window.innerHeight - height - MENU_MARGIN)
      )
      setPosition({ left, top })
    }
  }, [request])

  useEffect(() => {
    if (!request) return
    const firstEnabled = request.items.findIndex((item) => item.enabled !== false)
    if (firstEnabled >= 0) itemRefs.current[firstEnabled]?.focus()
  }, [request])

  if (!request) return null

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (request.items.length === 0) return
    const enabledIndexes = request.items.flatMap((item, index) =>
      item.enabled === false ? [] : [index]
    )
    if (enabledIndexes.length === 0) return

    const focusedIndex = itemRefs.current.findIndex((node) => node === document.activeElement)
    const enabledPosition = enabledIndexes.indexOf(focusedIndex)
    const delta = event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey) ? 1 : -1

    let nextIndex: number | null = null
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      nextIndex =
        enabledIndexes[(enabledPosition + delta + enabledIndexes.length) % enabledIndexes.length] ??
        null
    } else if (event.key === 'Home') {
      nextIndex = enabledIndexes[0] ?? null
    } else if (event.key === 'End') {
      nextIndex = enabledIndexes[enabledIndexes.length - 1] ?? null
    } else if (event.key === 'Tab') {
      nextIndex =
        enabledIndexes[(enabledPosition + delta + enabledIndexes.length) % enabledIndexes.length] ??
        null
    }

    if (nextIndex === null) return
    event.preventDefault()
    itemRefs.current[nextIndex]?.focus()
  }

  const container = request.container
  const maxHeight = container
    ? Math.max(120, Math.min(MAX_MENU_HEIGHT, container.clientHeight - MENU_MARGIN * 2))
    : MAX_MENU_HEIGHT
  const style = container
    ? {
        position: 'absolute' as const,
        left:
          position?.left ??
          Math.max(MENU_MARGIN, request.x - container.getBoundingClientRect().left),
        top:
          position?.top ?? Math.max(MENU_MARGIN, request.y - container.getBoundingClientRect().top),
        maxHeight
      }
    : {
        position: 'fixed' as const,
        left: position?.left ?? request.x,
        top: position?.top ?? request.y,
        maxHeight
      }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={t('menu.actions')}
      data-testid="app-context-menu"
      className="z-[80] min-w-[176px] max-w-[280px] animate-in fade-in-0 zoom-in-95 origin-top-left overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-xl"
      style={style}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDownCapture={(event) => event.stopPropagation()}
      onKeyDown={onMenuKeyDown}
    >
      {request.items.map((item, index) => {
        const disabled = item.enabled === false
        return (
          <button
            key={`${item.id}-${index}`}
            ref={(node) => {
              itemRefs.current[index] = node
            }}
            type="button"
            role="menuitem"
            disabled={disabled}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50',
              'disabled:pointer-events-none disabled:opacity-40',
              item.danger
                ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10'
                : 'text-ink hover:bg-amber-100/70 focus-visible:bg-amber-100/70'
            )}
            onClick={() => close(item.id)}
          >
            <span className="truncate">{item.label}</span>
          </button>
        )
      })}
    </div>,
    container ?? document.body
  )
}
