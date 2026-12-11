import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppShell } from './AppShell'
import { useSubscriptionStore } from '@/features/subscription/store'
import { MACOS_TRAFFIC_LIGHT_INSET_PX } from '@shared/window-chrome'

function stubApi(): Window['api'] {
  return {
    files: { getPathForFile: vi.fn(() => '/tmp/feeds.opml') },
    subscription: {
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      previewOpmlPath: vi.fn(async () => ({
        ok: true as const,
        data: {
          filePath: '/tmp/feeds.opml',
          items: [{ title: 'A', feedUrl: 'https://example.com/a.xml', folderName: null }]
        }
      })),
      importOpmlItems: vi.fn(async () => ({
        ok: true as const,
        data: { filePath: '', added: 2, skipped: 1, failed: [] }
      })),
      onChanged: vi.fn(() => () => {}),
      onDeepLinkSubscribe: vi.fn(() => () => {})
    },
    episode: { search: vi.fn(async () => ({ ok: true as const, data: [] })) },
    download: {
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      onProgress: vi.fn(() => () => {})
    },
    playback: {
      getLastSession: vi.fn(async () => ({ ok: true as const, data: null })),
      getRegisteredShortcuts: vi.fn(async () => ({ ok: true as const, data: {} })),
      onCommand: vi.fn(() => () => {}),
      onDeepLinkPlay: vi.fn(() => () => {})
    },
    queue: { load: vi.fn(async () => ({ ok: true as const, data: null })) },
    settings: {
      get: vi.fn(async () => ({
        ok: true as const,
        data: { playbackRate: 1, openFullPlayerDefault: false }
      }))
    },
    window: {
      isMaximized: vi.fn(async () => ({ ok: true as const, data: false }))
    },
    clipboard: { writeText: vi.fn(async () => ({ ok: true as const, data: undefined })) },
    platform: 'win32'
  } as unknown as Window['api']
}

describe('AppShell OPML drag import', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.api = stubApi()
  })

  afterEach(() => {
    cleanup()
  })

  it('opens a preview instead of importing a dropped OPML file', async () => {
    const load = vi.fn()
    useSubscriptionStore.setState({ podcasts: [], loading: false, load } as never)

    render(<AppShell />)
    const file = new File(['<opml />'], 'feeds.opml', { type: 'text/xml' })
    fireEvent.drop(screen.getByTestId('app-shell'), { dataTransfer: { files: [file] } })

    await waitFor(() =>
      expect(window.api.subscription.previewOpmlPath).toHaveBeenCalledWith({
        filePath: '/tmp/feeds.opml'
      })
    )
    expect(window.api.subscription.importOpmlItems).not.toHaveBeenCalled()
    expect(await screen.findByText('导入预览')).toBeInTheDocument()
  })

  it('imports after confirming the OPML preview', async () => {
    const load = vi.fn()
    useSubscriptionStore.setState({ podcasts: [], loading: false, load } as never)

    render(<AppShell />)
    await waitFor(() => expect(load).toHaveBeenCalled())
    load.mockClear()

    const file = new File(['<opml />'], 'feeds.opml', { type: 'text/xml' })
    fireEvent.drop(screen.getByTestId('app-shell'), { dataTransfer: { files: [file] } })

    expect(await screen.findByText('导入预览')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '导入选中项' }))

    await waitFor(() => expect(window.api.subscription.importOpmlItems).toHaveBeenCalled())
    expect(load).toHaveBeenCalled()
  })

  it('rejects a dropped non-OPML file without importing', async () => {
    render(<AppShell />)
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' })
    fireEvent.drop(screen.getByTestId('app-shell'), { dataTransfer: { files: [file] } })

    expect(await screen.findByText('请拖入 .opml 或 .xml 订阅文件')).toBeInTheDocument()
    expect(window.api.subscription.previewOpmlPath).not.toHaveBeenCalled()
    expect(window.api.subscription.importOpmlItems).not.toHaveBeenCalled()
  })
})

describe('AppShell editable context menu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.api = stubApi()
  })

  afterEach(() => {
    cleanup()
  })

  it('offers copy for a selected text range outside an input', async () => {
    render(<AppShell />)

    const paragraph = document.createElement('p')
    paragraph.textContent = '可复制文本'
    document.body.appendChild(paragraph)
    const range = document.createRange()
    range.selectNodeContents(paragraph)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)

    try {
      fireEvent.contextMenu(paragraph)

      const menu = await screen.findByRole('menu', { name: '操作' })
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((item) => item.textContent)
      ).toEqual(['复制'])
      fireEvent.click(within(menu).getByRole('menuitem', { name: '复制' }))

      await waitFor(() => {
        expect(window.api.clipboard.writeText).toHaveBeenCalledWith('可复制文本')
      })
    } finally {
      selection.removeAllRanges()
      paragraph.remove()
    }
  })

  it('shows app-rendered cut/copy/paste/selectAll for an input portaled outside the shell', async () => {
    render(<AppShell />)

    const input = document.createElement('input')
    input.value = 'hello'
    input.setSelectionRange(1, 3)
    document.body.appendChild(input)

    expect(screen.getByTestId('app-shell').contains(input)).toBe(false)

    try {
      fireEvent.contextMenu(input)

      const menu = await screen.findByRole('menu', { name: '操作' })
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((item) => item.textContent)
      ).toEqual(['剪切', '复制', '粘贴', '全选'])
      expect(within(menu).getByRole('menuitem', { name: '剪切' })).toBeEnabled()

      fireEvent.click(within(menu).getByRole('menuitem', { name: '全选' }))

      await waitFor(() => expect(input.selectionStart).toBe(0))
      expect(input.selectionEnd).toBe(5)
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    } finally {
      input.remove()
    }
  })
})

describe('AppShell macOS traffic-light inset', () => {
  afterEach(() => {
    cleanup()
  })

  it('offsets the brand from native traffic lights and hides custom window controls on macOS', () => {
    window.api = { ...stubApi(), platform: 'darwin' }
    render(<AppShell />)

    expect(screen.getByTestId('app-titlebar')).toHaveStyle({
      paddingLeft: `${MACOS_TRAFFIC_LIGHT_INSET_PX}px`
    })
    expect(screen.getByTestId('macos-traffic-light-spacer')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '最小化' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '最大化' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '关闭' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('app-brand-icon')).not.toBeInTheDocument()
    expect(screen.getByText('博播')).toBeInTheDocument()
    expect(screen.getByText('BiuPodcast')).toBeInTheDocument()
  })

  it('keeps custom window controls and default padding on Windows', () => {
    window.api = stubApi()
    render(<AppShell />)

    expect(screen.getByTestId('app-titlebar')).not.toHaveStyle({
      paddingLeft: `${MACOS_TRAFFIC_LIGHT_INSET_PX}px`
    })
    expect(screen.queryByTestId('macos-traffic-light-spacer')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '最小化' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '关闭' })).toBeInTheDocument()
    expect(screen.getByTestId('app-brand-icon')).toBeInTheDocument()
  })
})
