import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ContextMenuHost } from '@/components/ContextMenuHost'
import { isEditableContextTarget, runEditCommand, showContextMenu } from './context-menu'

function renderHost(): void {
  render(<ContextMenuHost />)
}

describe('showContextMenu', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders the app menu at the pointer and resolves the picked id', async () => {
    renderHost()

    const picked = showContextMenu(
      [
        { id: 'copy', label: '复制' },
        { id: 'remove', label: '删除', danger: true }
      ],
      { clientX: 40, clientY: 50 }
    )

    const menu = await screen.findByRole('menu', { name: '操作' })
    expect(menu).toHaveStyle({ left: '40px', top: '50px' })

    fireEvent.click(within(menu).getByRole('menuitem', { name: '复制' }))

    await expect(picked).resolves.toBe('copy')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes with Escape and resolves null', async () => {
    renderHost()

    const picked = showContextMenu([{ id: 'copy', label: '复制' }])
    await screen.findByRole('menu')

    fireEvent.keyDown(document, { key: 'Escape' })

    await expect(picked).resolves.toBeNull()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes when the pointer goes down outside the menu', async () => {
    renderHost()

    const picked = showContextMenu([{ id: 'copy', label: '复制' }])
    await screen.findByRole('menu')

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    try {
      fireEvent.pointerDown(outside)
      await expect(picked).resolves.toBeNull()
    } finally {
      outside.remove()
    }
  })

  it('moves focus between enabled items and skips disabled ones', async () => {
    renderHost()

    const picked = showContextMenu([
      { id: 'cut', label: '剪切', enabled: false },
      { id: 'copy', label: '复制' },
      { id: 'paste', label: '粘贴' }
    ])
    const menu = await screen.findByRole('menu')
    const copy = within(menu).getByRole('menuitem', { name: '复制' })
    const paste = within(menu).getByRole('menuitem', { name: '粘贴' })

    expect(copy).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(paste).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(copy).toHaveFocus()

    fireEvent.click(copy)
    await expect(picked).resolves.toBe('copy')
  })

  it('stops Escape from reaching the dialog underneath', async () => {
    renderHost()
    const underlying = vi.fn()
    document.body.addEventListener('keydown', underlying)

    const picked = showContextMenu([{ id: 'copy', label: '复制' }])
    await screen.findByRole('menu')
    try {
      fireEvent.keyDown(document.body, { key: 'Escape' })
      await expect(picked).resolves.toBeNull()
      expect(underlying).not.toHaveBeenCalled()
    } finally {
      document.body.removeEventListener('keydown', underlying)
    }
  })

  it('stays open when the menu itself scrolls', async () => {
    renderHost()

    const picked = showContextMenu([{ id: 'copy', label: '复制' }])
    const menu = await screen.findByRole('menu')

    fireEvent.scroll(menu)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.click(within(menu).getByRole('menuitem', { name: '复制' }))
    await expect(picked).resolves.toBe('copy')
  })

  it('resolves null when no host is mounted', async () => {
    await expect(showContextMenu([{ id: 'copy', label: '复制' }])).resolves.toBeNull()
  })
})

describe('runEditCommand', () => {
  it('selects all text in an input', async () => {
    const input = document.createElement('input')
    input.value = 'hello'
    document.body.appendChild(input)
    try {
      await runEditCommand('selectAll', input)
      expect(input.selectionStart).toBe(0)
      expect(input.selectionEnd).toBe(5)
    } finally {
      input.remove()
    }
  })

  it('reads the clipboard and inserts it at the caret', async () => {
    const readText = vi.fn(async () => ({ ok: true as const, data: '粘贴' }))
    window.api = { clipboard: { readText } } as unknown as Window['api']

    const input = document.createElement('input')
    input.value = 'ab'
    input.setSelectionRange(1, 1)
    document.body.appendChild(input)

    const exec = vi.fn()
    const original = document.execCommand
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec })
    try {
      await runEditCommand('paste', input)
      expect(readText).toHaveBeenCalledTimes(1)
      expect(exec).toHaveBeenCalledWith('insertText', false, '粘贴')
    } finally {
      input.remove()
      if (original) {
        Object.defineProperty(document, 'execCommand', { configurable: true, value: original })
      } else {
        Reflect.deleteProperty(document, 'execCommand')
      }
    }
  })
})

describe('isEditableContextTarget', () => {
  it('accepts input and textarea elements only', () => {
    expect(isEditableContextTarget(document.createElement('input'))).toBe(true)
    expect(isEditableContextTarget(document.createElement('textarea'))).toBe(true)
    expect(isEditableContextTarget(document.createElement('div'))).toBe(false)
    expect(isEditableContextTarget(null)).toBe(false)
  })
})
