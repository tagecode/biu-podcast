# 页面内原生控件一致性审计

日期：2026-12-11
范围：`src/renderer/src`（渲染进程页面与组件）

## 背景

订阅列表顶部的分类筛选此前使用浏览器原生 `<select>`，与相邻的 Radix 排序下拉视觉不一致。本次对渲染层做完整排查，把**页面内**的原生表单控件、浏览器原生弹窗、原生 `title` 提示与右键菜单统一替换为项目组件；系统级交互（文件选择器、应用菜单、托盘菜单）保留原生实现，见文末边界说明。

## 已替换

| 位置 | 原实现 | 现实现 |
| --- | --- | --- |
| `features/subscription/components/SubscriptionListView.tsx` | 分类筛选原生 `<select>` | Radix `Select`（与排序下拉同款） |
| `features/settings/pages/SettingsPage.tsx` | 5 个原生 checkbox：登录自启、默认全屏、系统通知、关闭到托盘、诊断日志 | `components/ui/checkbox.tsx` |
| `features/subscription/components/OpmlImportPreviewDialog.tsx` | 2 个原生 checkbox（全选、单条） | `Checkbox` |
| `features/subscription/components/UnsubscribeDialog.tsx` | 1 个原生 checkbox（同时删除本地数据） | `Checkbox` |
| `features/subscription/components/SubscriptionListView.tsx` | 1 个原生 checkbox（仅已下载） | `Checkbox` |
| `features/playback/components/PlayerShell.tsx` | 全屏播放器原生 `<input type="range">` 进度条 | Radix `Slider`（带 `aria-label="播放进度"`） |
| `features/playlist/pages/PlaylistsPage.tsx` | `window.prompt` 重命名、`window.confirm` 删除 | `PlaylistNameDialog` / `DeletePlaylistDialog` |
| `features/settings/pages/SettingsPage.tsx` | 下载目录的 `title` 原生提示 | Radix `Tooltip` |
| `features/playlist/pages/PlaylistsPage.tsx` | 文本字符 `✎` 作为重命名图标 | `lucide-react` `Pencil`，与删除图标同风格 |
| 全局右键菜单（订阅卡片/播放列表/单集/文件夹/文本输入/选中文本） | Electron `Menu.popup` + 原生菜单 | `components/ContextMenuHost.tsx` 应用内菜单：文本编辑、选中文本复制、danger 项、二级菜单、键盘导航 |

## 新增组件

- `src/renderer/src/components/ui/checkbox.tsx`
  - 保留真实 `<input type="checkbox">`（键盘操作、`getByRole('checkbox')`、表单语义不变），仅把视觉层换成项目方框与对勾。
  - 通过 `peer-*` 处理选中、聚焦环与禁用态。
- `src/renderer/src/components/ui/slider.tsx`
  - 基于已安装的 `@radix-ui/react-slider`；Thumb 接收 `aria-label`，轨道/滑块使用 amber 主题。
- `src/renderer/src/components/ContextMenuHost.tsx`
  - 全局单实例的右键菜单宿主；支持文本编辑、危险项、二级菜单、方向键/Tab/Home/End、Escape 与外部点击关闭。
  - 通过 `lib/context-menu.ts` 暴露 `showContextMenu(items, event?, container?)`，保持调用点无感知。

## 兼容与测试

- `src/renderer/src/test/setup.ts` 为 jsdom 补齐 `ResizeObserver`、`hasPointerCapture`、`scrollIntoView`，Radix Select / Slider 的交互测试可在 Vitest 中运行；真实浏览器不受影响。
- 更新测试：
  - 分类筛选改为“打开下拉 → 选择分类”。
  - 播放列表重命名/删除改为断言自定义 Dialog 的输入与按钮。
  - 新增全屏播放器进度条可访问性断言。
  - 右键菜单测试挂载 `ContextMenuHost`，真实点击菜单项；覆盖键盘导航、外部关闭、禁用项、文本编辑与选中文本复制。
- 右键菜单实现：
  - `lib/context-menu.ts` 保持 `showContextMenu(items, event?, container?)` 的异步签名，调用点无需感知渲染层。
  - Dialog 内右键时菜单渲染到对应 `[role="dialog"]` 容器，避免 Radix 焦点陷阱把对话框关闭。
  - 文本编辑的粘贴通过新增只读 IPC `clipboard:read-text` 读取系统剪贴板，再用 `document.execCommand('insertText')` 插入；Electron 中 `document.execCommand('paste')` 不生效（实测）。
  - 非输入区域的选中文本保留“复制”菜单；功能卡片/列表的右键菜单先 `preventDefault`，不会被该兜底菜单覆盖。
- 验证结果：
  - `eslint .` 0 问题
  - `tsc`（node + web）通过
  - Vitest：73 个测试文件、398 个用例全部通过
  - 覆盖率门禁通过（All files 88.47% stmts / 76.31% branch / 90.33% funcs / 91.26% lines）
  - `electron-vite build` 通过
  - Playwright E2E：16 个用例全部通过
  - 手动启动应用检查：订阅页分类/排序下拉一致、设置页复选框一致、播放列表重命名弹窗正常；订阅卡/播放列表/Dialog 内右键菜单均正常，复制、粘贴、全选可用；设置页长文本选中后可复制；Escape 只关闭菜单、不关闭 Dialog

## 保留的原生交互（有意）

以下属于操作系统级交互，不是页面内嵌控件；替换成 HTML 会破坏平台习惯与可访问性：

- 文件/目录选择：`dialog.showOpenDialog` / `showSaveDialog`（导入 OPML、备份、选择下载目录）。
- 应用菜单与托盘菜单：Electron `Menu`（macOS 顶部菜单栏、Windows/Linux 托盘）。
- 窗口标题栏由应用自绘，不在本次范围。

右键菜单已改为应用内绘制。系统级菜单（macOS 应用菜单、托盘菜单）仍由 Electron `Menu` 提供，这是桌面平台惯例，不属于页面内控件。
