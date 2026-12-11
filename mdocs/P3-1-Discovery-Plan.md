# P3-1 播客发现 / 搜索 · 任务级计划

> 状态：代码与自动化验证完成，待手工 UI 验收（2026-12-11）
> 前置：P2.5 收尾完成；`pnpm test` 在 macOS 上恢复全绿，CI 增加 macOS 测试任务。
> 关联：`mdocs/P2.5.md` §1 P3 候选、`mdocs/Prd.md` §6.6 播客发现、`mdocs/Feature.md` §2.1。

## 1. 目标

把首次使用的核心路径从「必须知道 RSS 地址」改成「搜播客名字就能订阅」：

```
打开应用 → 发现播客 → 搜索关键词 → 查看结果 → 一键订阅 → 回到订阅列表
```

成功标准：

- 新用户无需离开应用即可完成第一次订阅；
- 已有用户可以从订阅页随时发现并添加新播客；
- 搜索失败、断网、重复订阅都有明确反馈，不阻塞本地已有功能；
- 不引入自建服务端，不改变本地优先的数据边界。

## 2. 非目标（本项不做）

- 热门榜单、分类浏览、编辑精选；
- Podcast Index API key 配置（后续可作为第二数据源）；
- 单集搜索（订阅页已有本地单集搜索）；
- Apple Podcasts / Spotify 分享链接解析（可作为 P3-1b 增量）；
- 搜索历史、个性化推荐。

## 3. 数据源

使用 **iTunes Search API**（无需密钥，固定域名 `https://itunes.apple.com`）：

```
GET /search?media=podcast&entity=podcast&term=<query>&limit=<1..50>&country=<CN|US>
```

- 只信任 `feedUrl` 为 http(s) 且可解析的结果；
- 按 `feedUrl` 去重；
- 超时 8s；HTTP 非 2xx、JSON 结构异常、网络错误都映射为可读错误；
- 结果缓存 5 分钟（按 country + query + limit），避免用户输入时打满 Apple 的限流；
- `country` 由渲染层按当前语言决定：中文 → `CN`，英文 → `US`。

## 4. IPC 契约

`src/shared/ipc-channels.ts`：

```ts
discovery: {
  search: 'discovery:search'
}
```

`src/shared/ipc-contract.ts`：

```ts
SearchPodcastsInputSchema = z.object({
  query: z.string().trim().min(1).max(100),
  limit: z.number().int().min(1).max(50).optional().default(25),
  country: z.string().regex(/^[A-Z]{2}$/).optional().default('CN')
})

interface DiscoveredPodcast {
  appleId: number
  title: string
  author: string | null
  coverUrl: string | null
  feedUrl: string
  episodeCount: number | null
  genre: string | null
  subscribed: boolean
}

interface DiscoverSearchResult {
  query: string
  items: DiscoveredPodcast[]
}
```

主进程在返回前查一次现有订阅（`normalizeFeedUrl` 后比较），填充 `subscribed`，避免渲染层重复实现 URL 归一化。

## 5. 主进程

新增 `src/main/features/discovery/`：

- `itunes.ts`：纯函数式客户端 + 结果映射
  - `searchItunesPodcasts({ query, limit, country, fetchFn, timeoutMs })`
  - 错误码复用 `TIMEOUT` / `NETWORK_ERROR`，新增 `DISCOVERY_ERROR`；
- `discovery.service.ts`：缓存 + `subscribed` 标注
  - `DiscoveryService` 支持注入 `fetchFn` / `now` / `listSubscribedFeedUrls`，便于单测；
- `handlers.ts`：注册 `discovery:search`，错误经 `registerHandler` 统一包装。

单测覆盖：

- 正常结果映射、缺字段降级、无 `feedUrl` 过滤、去重；
- 中文/英文 storefront 参数；
- HTTP 500、超时、网络错误、非法 JSON；
- 缓存命中与过期；
- `subscribed` 标记（含尾斜杠/大小写归一化）。

## 6. 渲染层

- `features/subscription/api.ts`：`searchPodcasts()` 解包 `IpcResult`；
- 新增 `components/DiscoverDialog.tsx`：
  - 点击搜索或按 Enter 触发（不做输入即搜，避免误触与无谓请求）；
  - 结果行展示封面、标题、作者、分类/集数、订阅按钮；
  - 已订阅结果禁用并显示「已订阅」；
  - 订阅复用 `useSubscriptionStore.add(feedUrl)`，成功后本地即时标记，不关闭对话框，方便连续添加；
  - 断网、超时、服务异常显示对应文案；
  - 底部标注「搜索结果来自 Apple Podcasts」。
- `SubscriptionListView`：
  - 头部增加「搜索播客」入口（离线时禁用）；
  - 空状态主按钮改为「搜索并订阅」，次按钮保留「粘贴 RSS 链接」；
- i18n：`zh.ts` / `en.ts` 同步新增 `subscription.discover*` 文案。

## 7. 验收清单

- [x] 空订阅状态可直接搜索并完成首次订阅；
- [x] 已订阅播客在结果中显示「已订阅」，不会重复请求；
- [ ] 中文/英文界面使用对应 storefront，搜索结果合理（待手工验收：中文 → CN，英文 → US）；
- [x] 断网、超时、HTTP 失败均有可读提示，应用不崩溃；
- [x] 采用「缓存 + 仅点击/Enter 触发」而非输入即搜，降低 Apple 限流风险（未做压力实测）；
- [x] lint / typecheck / test / coverage 全绿（macOS 本地已验证；Linux CI 待推送；discovery 已纳入覆盖率门禁，96.93% statements）；
- [x] 无新增运行时依赖，无自建服务端，无遥测。

## 8. 风险与回退

| 风险 | 处理 |
| --- | --- |
| iTunes API 不可用或限流 | 缓存 + 仅手动触发；错误提示；本地订阅/播放完全不受影响；后续可接 Podcast Index |
| 搜索结果 feedUrl 失效 | 订阅时复用现有 `fetchAndParseFeed` 校验，失败按原错误提示 |
| 中文播客在 CN store 覆盖不全 | 后续增加 storefront 切换或双 store 合并；本项先按语言选择 |
| 结果版权/归属 | UI 明确标注来源 Apple Podcasts，不缓存封面到本地 |

## 9. 交付节奏

1. 契约 + 主进程客户端/服务 + 单测（约 1 天）；
2. IPC/preload + 渲染对话框 + 空状态入口（约 1 天）；
3. i18n、错误映射、手工验收、文档回填（约 0.5 天）。
