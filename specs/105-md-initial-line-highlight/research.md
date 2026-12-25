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

## Technical Decisions

### Decision 1: 复合导航键隔离跨会话与多副本标签页

- **Decision**: 将 `resolveNavigationKey(tabId, resourceAddress)` 调整为同时纳入非空 `tabId` 与非空 `resourceAddress`，返回 `tab:<tabId>::<resourceAddress>`；任一为空时分别回退为 `tab:<tabId>` 或 `addr:<resourceAddress>`。
- **Rationale**: 宿主工作区文件 `resourceAddress`（`tab.contentId`）形如 `dsh-resource://file/session/<sessionId>/<path>`，天然携带会话 ID 与文件路径；与 `tabId` 组合后，跨会话同序号 `tabId` 与同会话同文件副本标签页均互不碰撞，且同一标签页在宿主渲染态与源码编辑态之间切换时共享完全一致的导航键。
- **Alternatives considered**: 仅改用 `resourceAddress` 作为键——同一会话打开同一文件的两个副本标签页会互相覆盖导航状态。

### Decision 2: 通过 `tab.signal` 绑定标签页生命周期清理

- **Decision**: 在 `LineNavigationTracker` 新增 `bindSignal(key, signal)`，监听宿主 `useTabInfo().tab.signal` 的 `abort` 事件自动清理 `handled` 与 `fallbackLine`；同一 `key` 绑定新的 `AbortSignal` 实例时立即解除旧监听并清空旧状态；`clear(key)` 与 `reset()` 同步解除已注册监听器。
- **Rationale**: 宿主每次创建或撤销恢复标签页都会生成独立的 `AbortController` 与 `signal`，并在关闭时触发 `abort`。以原生 `AbortSignal` 驱动清理既彻底消除关闭后撤销恢复时的 `revision` 重置碰撞，又避免长期会话中 `Map` 条目泄漏，且在纯 Node 单元测试中无需 DOM 即可确定性验证。
- **Alternatives considered**: 依赖 React 组件卸载 `useEffect` 清理——切换标签页时宿主可能卸载正文组件，若在卸载时清空会导致切回原标签页重复触发高亮。

### Decision 3: `MarkdownLineHighlighter` 有限帧重试与成功后再提交

- **Decision**: 在 `MarkdownLineHighlighter` 的 `reveal` 分支先对空文档（`eof` 且 `resolveMarkdownLineTarget` 返回 `undefined`）直接结算，其余情况在双帧等待宿主滚动恢复后，以最多 30 帧的 `requestAnimationFrame` 窗口重试定位 `[data-document-markdown]` 与执行 `revealMarkdownRenderedLine`，仅在返回 `true` 时调用 `lineNavigationTracker.commit`。`EditableDocumentBody` 的草稿渲染预览分支同步采用返回值校验后再提交。
- **Rationale**: 防止渲染正文晚一帧挂载时提前吞掉 `revision` 或静默放弃首次高亮，同时保持有界重试避免无限帧循环。
- **Alternatives considered**: 延长固定延时 `setTimeout`——引入不稳定等待且在慢帧环境下仍可能失配。

### Decision 4: 顶部路径栏对 Windows 盘符与 UNC 路径统一归一化为 `` 展示（Issue I-001）

- **Decision**: 在 `src/client/sidebar-file-tools/path-bar-edit.tsx` 新增纯函数 `normalizePathBarDisplayPath(rawPath)` 并在 `resolvePathBarLabelText` 中调用，将 Windows 盘符路径与 UNC 路径内的 `/` 替换为 ``，其余 POSIX 路径、相对路径与空串保持不变。
- **Rationale**: 宿主 `TextPreview.tsx` 在 `useResource<'file'>` 的 `stat` 完成前以 `file.path`（URI 解析出的 `/` 路径）渲染 `PathLabel`，`stat` 完成后再替换为 `meta.value.absolutePath`（Windows 原生 `` 路径）。在 `resolvePathBarLabelText` 入口完成展示归一化后，首次渲染值与 `stat` 返回值字符完全一致，消除斜杠跳变且避免多余重渲染。
- **Alternatives considered**: 等待 `meta` 返回后再挂载路径输入框——会暴露宿主原 `PathLabel` 的 `/` 路径，反而出现更明显的闪烁。
