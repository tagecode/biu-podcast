export interface ContextMenuItem {
  id: string
  label: string
  enabled?: boolean
  danger?: boolean
}

export interface MenuRequest {
  items: ContextMenuItem[]
  x: number
  y: number
  /** Portal target; dialogs pass their content so the menu stays inside the focus trap. */
  container?: HTMLElement | null
  resolve: (id: string | null) => void
}

interface ContextMenuHostHandle {
  open: (request: MenuRequest) => void
}

let host: ContextMenuHostHandle | null = null

/** Registered by `ContextMenuHost` so `showContextMenu` can render into the app. */
export function registerContextMenuHost(next: ContextMenuHostHandle | null): void {
  host = next
}

/**
 * Opens the app-rendered context menu and resolves with the picked item id,
 * or null when the menu is dismissed.
 */
export async function showContextMenu(
  items: ContextMenuItem[],
  event?: { clientX: number; clientY: number },
  container?: HTMLElement | null
): Promise<string | null> {
  const currentHost = host
  if (!currentHost || items.length === 0) return null
  return new Promise<string | null>((resolve) => {
    currentHost.open({
      items,
      x: Math.round(event?.clientX ?? window.innerWidth / 2),
      y: Math.round(event?.clientY ?? window.innerHeight / 2),
      container,
      resolve
    })
  })
}

export function isEditableContextTarget(
  target: EventTarget | null
): target is HTMLInputElement | HTMLTextAreaElement {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
}

export type EditCommand = 'cut' | 'copy' | 'paste' | 'selectAll'

export function isEditCommand(value: string): value is EditCommand {
  return value === 'cut' || value === 'copy' || value === 'paste' || value === 'selectAll'
}

/** Applies an edit command to the input/textarea the menu was opened on. */
export async function runEditCommand(
  command: EditCommand,
  target: HTMLInputElement | HTMLTextAreaElement
): Promise<void> {
  target.focus()
  if (command === 'selectAll') {
    target.select()
    return
  }
  if (command === 'cut' || command === 'copy') {
    if (target.selectionStart === target.selectionEnd) return
    document.execCommand(command)
    return
  }
  if (command === 'paste') {
    const result = await window.api.clipboard.readText()
    if (!result.ok) return
    const start = target.selectionStart ?? target.value.length
    const end = target.selectionEnd ?? target.value.length
    target.focus()
    target.setSelectionRange(start, end)
    document.execCommand('insertText', false, result.data)
  }
}
