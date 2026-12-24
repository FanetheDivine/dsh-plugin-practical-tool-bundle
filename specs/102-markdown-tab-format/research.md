# Research: Markdown 行引用保留已打开标签页格式

## Repository Findings

- `src/client/sidebar-file-tools/index.tsx` 向宿主 `ctx.documentPreviews` 注册了 `EDITABLE_RICH_SOURCE_RENDERER_ID`（`priority: 'builtin'`，`loading: 'renderer'`，`extensions: RICH_PREVIEW_EXTENSIONS`），并以 `EditableDocumentBody` 覆盖 `sidebar.right.tab.document` 槽位。
- 宿主 `TextPreview` 对 `.md` 与 `.markdown` 文件默认选中内建 `MARKDOWN_BODY_ID` 渲染器；已打开标签页的 `state.rendererId` 由宿主 `TextStore` 按 `tabId` 维护，再次通过 `openResource` 导航到行时保留已有 `rendererId`。
- `src/client/sidebar-file-tools/markdown-line-highlight.tsx` 通过 `sidebar.right.tab.document.action` 槽位在 `MARKDOWN_BODY_ID` 下挂载 `MarkdownLineHighlighter`，在宿主 Markdown 渲染态下定位源码行对应元素、滚顶并施加 2 秒渐隐高亮。
- `src/client/sidebar-file-tools/editable-document.tsx` 在 `isMarkdownDoc` 为真且收到有效 `navigation.params.line` 时，于干净源码态调用 `trigger.click()` 切回宿主 Markdown 渲染态，于未保存源码态调用 `setPreviewDraft(true)` 切入草稿渲染预览态。
- `src/client/sidebar-file-tools/line-navigation.ts` 提供 `LineNavigationTracker` 状态机，当前 `LineNavigationInput.previewDraft` 仅支持 `exit-preview` 路径，未区分布尔保留预览与退出预览场景。
- `docs/how-it-works.md` 记录了「侧栏能力增强」行号导航与源码态自动切回渲染态的机制，需要同步更新。
- 宿主 `dsh-client-ui-sidebar-files` 的 `workspace-tree.ts` 仅向 `sidebar.files.tree` 传递 `meta: { kind: entry.type }`，未设置 `hidden` 字段，因此宿主原生 `files` Tab 中以 `.` 开头的文件与文件夹全部使用主前景色（`--dsw-alias-label-primary`）。
- 插件自定义文件夹 Tab（`dir-browser-tab.tsx` 与 `dir-search-model.ts`）目前向 `sidebar.files.tree` 传入 `meta: { kind, hidden }`，触发宿主 `FileTree.module.css` 的 `.hidden` 样式（`--dsw-alias-label-secondary`）；去除 `meta.hidden` 即可使浏览态与搜索态全部与宿主 `files` Tab 保持一致的原色展示，同时保留 `item.hidden` 的 `showHidden` 过滤语义。
- 宪章约束：
  - 原则 II：单元测试仅在纯 Node 环境验证纯逻辑函数输入输出与边界情况；前端交互变更须执行四重隔离实机验证。
  - 原则 III：机制变化须同步更新 `docs/how-it-works.md`。
  - 原则 IV：交付前通过 `pnpm format && pnpm run full-check`。
  - 原则 V：跟踪文件仅使用仓库内相对路径或公网 URL。

## Technical Decisions

### Decision 1: 复用宿主默认渲染选中与 `LineNavigationInput.preservePreview` 统一调度

- **Decision**: 保持未打开标签页依赖宿主 `TextPreview` 默认命中 `MARKDOWN_BODY_ID` 渲染态的路径；在 `LineNavigationInput` 增加可选 `preservePreview?: boolean`，由 `EditableDocumentBody` 传入 `preservePreview: isMarkdownDoc`，并在 `EditableDocumentBody` 移除切回宿主渲染态与切入草稿渲染态的强制切换分支。
- **Rationale**: 宿主 `TextPreview` 在新建 `.md`/`.markdown` 标签页时固定选择 `candidates[0]`（`MARKDOWN_BODY_ID`），已打开标签页则保留 `TextStore.byTab[tabId].rendererId`。移除 `EditableDocumentBody` 中的强制切换并由 `preservePreview` 区分「Markdown 草稿渲染态原地定位」与「源码态就地 `revealLine`」，使四种已打开状态全部严格沿用当前格式且纯函数状态机可在 Node 下完整单测。
- **Alternatives considered**: 在 `EditableDocumentBody` 通过读取 `sidebarRight.tabsIn` 猜测当前是否新开标签页——`TextPreview` 挂载时新标签页已写入 `tabsIn` 列表，无法可靠区分新旧状态且耦合宿主私有生命周期。

### Decision 2: 对齐宿主 `workspace-tree.ts` 仅传 `meta: { kind }`（Issue I-001）

- **Decision**: 在 `dir-browser-tab.tsx` 与 `dir-search-model.ts` 移除传入 `sidebar.files.tree` 的 `meta.hidden` 字段，仅保留 `meta: { kind }`；保持 `dir-browser-tab.tsx` 基于 `item.hidden` 的 `showHidden` 列表过滤与 `omitted: 'hidden'` 空态提示不变。
- **Rationale**: 与宿主原生 `files` Tab 的 `workspaceEntries` 实现一致，无需注入自定义 CSS 覆盖即可在浅色与深色主题下统一展示原色。
- **Alternatives considered**: 注入自定义 CSS 强制覆盖 `FileTree.module.css` 的 `.hidden`——增加脆弱样式耦合，且混淆哈希类名依赖。
