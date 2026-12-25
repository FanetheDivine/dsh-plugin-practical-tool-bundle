# Research: 修复多会话与重开标签页场景下首次点击文件行号引用未滚动高亮

## Repository Findings

- `src/client/sidebar-file-tools/line-navigation.ts` 导出模块级单例 `lineNavigationTracker` 及 `resolveNavigationKey(tabId, resourceAddress)`。当前 `resolveNavigationKey` 在 `tabId` 非空时仅返回 `tab:<tabId>`，忽略 `resourceAddress`（含 `sessionId` 与文件路径）。
- `src/client/sidebar-file-tools/markdown-line-highlight.tsx` 通过 `sidebar.right.tab.document.action` 槽位在宿主 `MARKDOWN_BODY_ID` 下挂载 `MarkdownLineHighlighter`，调用 `resolveNavigationKey(tabInfo?.tab?.id, contentId)` 驱动 `lineNavigationTracker`。首次挂载时仅在双 `requestAnimationFrame` 后读取一次 `[data-document-markdown]`，未找到时直接返回且无重试；调用 `revealMarkdownRenderedLine` 时未检查返回值即执行 `lineNavigationTracker.commit`。
- `src/client/sidebar-file-tools/editable-document.tsx` 的 `EditableDocumentBody` 同样调用 `resolveNavigationKey(tabInfo?.tab?.id, props.resourceAddress)` 与同一 `lineNavigationTracker` 单例协作处理代码与草稿渲染态的行号定位。
- 宿主 `@deepseek-ai/dsh-client-ui-sidebar-right` 的 `stores.ts`（`createSurface`）按会话各自初始化自增计数器 `counting(0)` 分配 `tab.id`（`tab1`、`tab2`、`tab3`…）。不同会话的同序号右侧栏标签页共享相同的 `tab.id`。
- 宿主 `TabDomain.navigate`（`tab-domain.ts`）为新创建的标签页实例设置 `navigation.revision = 1`，并在关闭后经撤销恢复或重新打开时为新生命周期分配新的 `tab.signal`（`AbortSignal`），重新从 `0`/`1` 计数 `revision`。
- 隔离实机复现证实：在会话 1 打开任意文件（即便不带行号），其标签页获得 `tab2` 且 `revision = 1`，向全局 `lineNavigationTracker` 写入 `tab:tab2 -> 1`；切到会话 2 首次点击带行号的 Markdown 文件链接（例如第 60-70 行）时，新标签页同样获得 `tab2` 且 `revision = 1`，`lineNavigationTracker.plan` 误判为已处理并返回 `noop`，导致仅展示渲染态而无滚动高亮；再次点击后 `revision` 增至 `2`，触发滚动与高亮。
- `tests/client-sidebar-line-navigation.test.ts` 覆盖 `line-navigation.ts` 的纯函数输入输出与边界测试；`docs/how-it-works.md` 记录行号导航机制。
- 宪章约束：
  - 原则 II：单元测试在纯 Node 环境验证纯逻辑函数输入输出与边界，禁止假 DOM、静态 HTML 断言与测 mock 自身；涉及前端 DOM 与宿主交互的变更须完成四重隔离实机测试。
  - 原则 III：机制变化同步更新 `docs/how-it-works.md`。
  - 原则 IV：交付前通过 `pnpm format && pnpm run full-check`。
  - 原则 V：跟踪文件仅包含仓库内相对路径或公网 URL。
