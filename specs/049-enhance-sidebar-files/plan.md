# Implementation Plan: 右侧文件栏增强

**Branch**: `feat/049-enhance-sidebar-files` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/049-enhance-sidebar-files/spec.md`

**Status**: Waived

## Open Decisions

*无未决项。*

## Clarifications

### Session 2026-12-15

- [P-001] 宿主文件系统读写与冲突保护：使用宿主 `ctx.workspaceFiles.scopeOf(sessionId)` 与 `ctx.fs`（`resolve` / `stat` / `readText` / `writeText` 配合 `replaceIfVersion`），在缺失 `ctx.fs` 的单测或轻量场景下可注入模拟接口；允许读写任意宿主可读可写文本文件，单文件读写上限 4 MiB。
- [P-002] 二态预览与编辑视图接管：通过 `sidebar.right.tab.document` 槽位以 `priority: -2` 同时覆盖宿主 `code` 与 `text` 渲染器键（优先于默认 `0` 与宿主 `source` 的 `-1`）；对无渲染预览态文本文件隐藏 `[data-document-viewer-menu]`，对有渲染预览态文本文件仅保留预览态与编辑态并隐藏菜单中多余的「纯文本」项。
- [P-003] 编辑器与查找能力：基于 CodeMirror 6（`@codemirror/state`、`@codemirror/view`、`@codemirror/commands`、`@codemirror/search`、`@codemirror/language`、`@lezer/highlight` 与常用语言包）内联进 `dist/client.js`，使用宿主一致的 `classHighlighter` + `tok-function` 语法类名与 `search({ top: true })` 内置查找面板，完整保持宿主「代码」视图原有搜索能力不变。
- [P-004] 隐藏项与透明度：通过 `localStorage` 键 `dsh.sidebar-files.workspace-search.v1` 预置未手动关闭过的工作区 `showHidden: true`，监听用户真实点击 `[data-files-show-hidden]` 记录单工作区手动关闭状态，并对已挂载面板即时同步；通过 `MutationObserver` 识别名称以 `.` 开头的 `li[data-files-entry="directory"]` 标记属性，CSS 仅对直接行容器 `> div` 应用 `opacity: 0.55`，悬停、聚焦与选中恢复 `1`。
- [P-005] 字号配置与持久化：新增 `GET`/`POST /api/dsh-practical-tools/sidebar-file-tools/config` 路由，读写 `sidebar-file-tools` 行配置中的 `fontSize`（`null` 表示宿主默认，或 `10` 至 `28` 整数像素），经宿主 `configEditor.edit()` 持久化至 profile；通过 `plugins.row.config` 槽位提供插件行配置面板，前端按生效值注入样式仅作用于 `[data-textpreview-body]` 与编辑器正文，预览页顶栏不添加任何字号按钮。
- [P-006] 正文编辑区与 DSH 原版 `SourcePreview` 视觉一致化（对应 D-011、D-012）：将 `@deepseek-ai/dsh-client-ui-primitives/client` 加入 `PLATFORM_MODULES` 保持 external，直接复用宿主原生 `Tooltip`、`writeClipboard` 与 14px 图标（`IconSaveOutlineRegular`、`IconRefreshOutlineRegular`、`IconSearchOutlineRegular`、`IconCopyOutlineRegular`、`IconCheckOutlineRegular`）；完整对齐宿主 `SourceBody.module.css`（无底色无分割线顶部栏、小写等宽语言名、无边框行号槽、`--shiki-token-*` 语法高亮配色与右上角悬浮查找卡片）；干净态仅展示「查找」与「复制」两个图标，有未保存改动时在「查找」左侧浮现未保存指示、放弃修改与保存图标（保存成功短暂切为勾选图标）。
- [P-007] 有渲染预览态文件的顶栏渲染名称一键直切（对应 D-012）：不重写宿主 `TextPreview` 整壳，改为协调宿主 `[data-document-viewer-menu]` 锚点按钮——固定展示对应渲染器名称（如「Markdown」），处于渲染预览态时加粗（`600`）并以宿主主题主色高亮，处于未渲染编辑态时恢复普通字重与次级颜色；点击锚点静默完成预览态 ↔ 编辑态直切且不闪现下拉菜单，未保存时仍拦截提醒。

## Review Record

- 2026-12-15 | Decision: Waived | Scope: current full document | Open items: none | Risks: 依赖宿主 `sidebar.right.tab.document` 槽位键名、`dsh.sidebar-files.workspace-search.v1` 存储键、`data-files-entry`/`data-files-path`/`data-document-viewer-menu` DOM 属性与 `ctx.fs` 契约，宿主升级需同步核对；`dist/client.js` 内联 CodeMirror 6 核心与常用语言包会增大客户端单包体积 — 用户明确指示「后续自行推进 等我验收」，按宪章 Governance 记录 `Waived` 并继续生成任务与实施。
- 2026-12-15 | Decision: Waived | Scope: current full document (P-006, P-007) | Open items: none | Risks: 依赖 `@deepseek-ai/dsh-client-ui-primitives/client` 平台模块、`--shiki-token-*` CSS 变量与宿主文档菜单门户项顺序 — 用户授权按同流程自主推进并保留实机现场。

## Summary

在 `dsh-plugin-practical-tool-bundle` 中新增默认启用的独立功能行 `sidebar-file-tools`（中文「右侧文件栏增强」，英文 `Sidebar file tools`），复用宿主右侧文件树与文档预览框架，补齐五项能力：未手动关闭的工作区默认显示 `.` 开头隐藏项、仅对隐藏文件夹行应用 `0.55` 透明度并在悬停/选中恢复清晰、文本文件「预览态 / 编辑态」二态切换与全量文本手动保存编辑（含外部变更冲突检测）、保留宿主代码视图原有文件内搜索能力，以及在插件行配置页中持久化调节右侧文本正文字号。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js `>=24.9.0`（ESM 宿主入口 + CJS 浏览器闭包产物）

**Primary Dependencies**:
- 宿主共享（保持 external，不新增 `@deepseek-ai/dsh-*` 依赖）：`@deepseek-ai/cordis`、React 19、宿主 `dsh-client-ui-primitives`、`dsh-client-ui-slots`、`dsh-client-ui-plugin-manager`
- 插件自备（列于 `devDependencies` 并由 `tsdown` 内联进 `dist/client.js`，避免向用户 profile 安装无运行时引用的客户端包）：`@codemirror/state`、`@codemirror/view`、`@codemirror/commands`、`@codemirror/search`、`@codemirror/language`、`@lezer/highlight` 及常用语言语法包（`javascript`、`json`、`markdown`、`yaml`、`html`、`css`、`python`、`xml`、`sql`）

**Storage**:
- `fontSize` 经宿主 `configEditor` 持久化到当前 profile 的 `cordis.patch.yml` 的 `sidebar-file-tools` 行配置中
- 隐藏项手动关闭记录持久化于浏览器 `localStorage`（`dsh.practical-tools.sft.manual-hidden-off.v1`），与宿主 `dsh.sidebar-files.workspace-search.v1` 协同

**Testing**: Vitest（`pnpm run test:code`、`pnpm run test:dist`）、Biome（`pnpm run lint`）、TypeScript（`pnpm run typecheck`）、真实 DSH 实例 + Playwright 浏览器端到端验证

**Target Platform**: DSH Web 客户端与桌面端（对齐 `@deepseek-ai/dsh@0.3.0-rc.2`）

**Project Type**: DSH 插件包内新增功能行（宿主子路径模块 + 前端子插件模块 + 行元数据与 SVG 图标）

**Performance Goals**:
- 隐藏项自动开启与透明度标记在目录树渲染后 `< 100ms` 内生效
- 文本文件读取与保存接口在常规代码文件（`< 512 KiB`）上 `< 100ms` 完成
- 禁用功能行后 1 个状态轮询周期内完全卸载注入槽位、样式表与监听器

**Constraints**:
- 单文本文件读写上限 `4 MiB`（`4 * 1024 * 1024` 字节），拒绝二进制与含 NUL 字节文件
- 合法字号范围：`null`（宿主默认）或 `[10, 28]` 整数像素
- 全部用户可见文案不得包含括号或破折号（符合 `tests/metadata.test.ts` 的 `FORBIDDEN_COPY_PATTERN`）
- 仓库内全部跟踪文件只包含公网 URL 与仓库内相对路径（宪章原则 V）

**Scale/Scope**: 1 个新功能行（`src/sidebar-file-tools/` + `src/client/sidebar-file-tools/` + `rows/sidebar-file-tools/`），更新根行状态、路由常量、前端状态监听、中英文字典、测试与归属文档

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查项 | 结果 | 说明 |
| --- | --- | --- | --- |
| I. 宿主依赖版本 | 全部 `@deepseek-ai/*` 依赖锁为 `0.3.0-rc.2` 且通过 `pnpm peers check` | PASS | 本次不新增或变更任何 `@deepseek-ai/*` 依赖；新增 CodeMirror 包属于纯第三方前端依赖，放入 `dependencies` 并打进 `dist/client.js` |
| II. 测试同步 | 新增宿主与前端单测、更新 metadata/package-pack 回归测试并执行端到端验证 | PASS | 为宿主文件读写/配置服务、前端隐藏项/透明度/编辑器/配置页与打包回归编写完整测试，并做真实 DSH 浏览器实测 |
| III. 文档结构 | 同步更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md`、`CHANGELOG.md`、元数据与文件/函数注释 | PASS | 每类信息只写入其归属文档，禁止互述，新增文件顶部与函数/常量均补齐一句话注释 |
| IV. 质量门禁 | 变更后执行 `pnpm format && pnpm check && pnpm build` | PASS | 每个实施阶段均验证格式、类型、Lint、单测与打包回归 |
| V. 公开引用 | 全部跟踪文件不含本机绝对路径或私有 URL | PASS | 所有代码、规格与文档仅使用仓库内路径或占位符 |

*Phase 1 设计完成后复核：全部五条原则继续 PASS。*

## Project Structure

### Documentation (this feature)

```text
specs/049-enhance-sidebar-files/
├── spec.md                  # 需求规格
├── plan.md                  # 本文件
├── research.md              # Phase 0 技术调研
├── data-model.md            # Phase 1 数据模型与状态流转
├── quickstart.md            # Phase 1 本地与端到端验收指南
├── contracts/
│   └── http-routes.md       # HTTP 路由契约
├── checklists/
│   └── requirements.md      # 规格质量检查清单
└── tasks.md                 # Phase 2 任务分解（由 /speckit-tasks 生成）
```

### Source Code (repository root)

```text
rows/sidebar-file-tools/
├── icon.svg                               # 36×36 风格一致行图标
└── locale/
    ├── en.json                            # 英文行元数据
    └── zh.json                            # 中文行元数据

src/
├── rows.ts                                # 新增行 id 与路由常量
├── row-status.ts                          # 纳管 sidebarFileTools 状态
├── sidebar-file-tools/
│   ├── index.ts                           # 功能行入口，注册 config 与 file 路由
│   ├── config.ts                          # 字号配置读写、校验与 configEditor 持久化
│   └── file-io.ts                         # 任意可读文本文件全量读取、原子写入与版本冲突校验
└── client/
    ├── index.ts                           # 前端入口（不变或注释同步）
    ├── status.ts                          # 纳管 sidebarFileTools 子插件装卸
    ├── locales.ts                         # 新增中英文前端字典键
    └── sidebar-file-tools/
        ├── index.tsx                      # 子插件装配入口（样式、隐藏项、编辑器、配置页）
        ├── hidden-files.ts                # 默认显示隐藏项、手动关闭记忆与隐藏文件夹透明度
        ├── font-size.ts                   # 字号配置读写、共享响应态与预览正文字号 CSS 注入
        ├── config-panel.tsx               # plugins.row.config 字号配置面板
        ├── draft-store.ts                 # 模块级草稿与冲突状态存储、实时按内容脏判与防抖/单飞磁盘核验
        ├── line-diff.ts                   # 零依赖 Myers/LCS 逐行 Diff 计算（前缀后缀裁剪，毫秒级性能）
        ├── tab-title-and-close.tsx        # sidebar.right.pane.tab.title 实心圆覆盖、Tab 关闭二次确认弹窗与 beforeunload
        ├── conflict-tabs.tsx              # 独立「冲突草稿 Tab」与左右分栏可编辑「Diff Tab」注册与正文组件
        ├── editor-engine.ts               # CodeMirror 6 封装、语言映射、Diff 行高亮扩展与宿主一致搜索面板
        └── editable-document.tsx          # 二态文档编辑组件、按需保存图标、同行内联提示与自动冲突 Tab 切换

tests/
├── sidebar-file-tools-host.test.ts        # 宿主 config 与 file-io 路由与冲突单测
├── client-sidebar-file-tools.test.ts      # 前端隐藏项、透明度、字号、配置页、草稿持久化、脏判、Diff 与冲突状态机单测
├── metadata.test.ts                       # 新增 sidebar-file-tools 子路径校验
├── row-status.test.ts                     # 新增 sidebarFileTools 状态断言
└── package-pack.test.ts                   # 验证新入口与行资源进包
```

### Phase 8 技术决策 (D-013 – D-016)

- **P-008（草稿持久化与防闪烁时序）**：将文档编辑状态抽离到模块级 `DraftStore`（按 `resourceAddress` 索引，支持 `useSyncExternalStore` 订阅），彻底避免宿主 `autoRefresh` / `loading` 切态卸载重挂导致草稿丢失或一帧闪烁。脏状态严格按内容实时判定（`draftText !== diskText`，引用与长度短路 O(1)）。外部磁盘变更核验采用「事件驱动（宿主推送 `hostText` 变化 + `window.focus` / `visibilitychange` + 保存前）+ 150ms 防抖单飞 `AbortController` + 仅在页面可见且存在未保存编辑态时 4000ms 低频兜底」，避免高频轮询卡顿与并发竞态。
- **P-009（顶部 Tab 实心圆与关闭二次确认）**：通过 `sidebar.right.pane.tab.title`（`key: '@deepseek-ai/dsh-client-ui-sidebar-documentpreview'`、`priority: -2`）复用宿主 `FileTypeIcon` 与 `classifyFileType`，在文件图标左侧原生渲染实时响应的实心圆点（零 DOM 补丁、零跳变）。在文档捕获阶段拦截 `[data-dockkit-tab-close]` 点击与 Tab 中键关闭，结合 `ctx.sidebarRight.tabsIn(sessionId)` 精确定位目标 Tab 是否未保存，未保存时弹出 DSH 风格三选一模态确认框（保存并关闭 / 不保存 / 取消），并注册 `beforeunload` 保护浏览器关闭与刷新；渲染切换按钮按 D-016 不弹窗，仅在正文顶栏同行左侧显示轻量提示。
- **P-010（冲突 Tab 自动切换与释放原文件 Tab）**：当未保存文档检测到磁盘外部变更冲突（或保存返回 `409`）时，将草稿提升为独立冲突记录（带 `conflictId`、保留草稿、记录最新磁盘文本与版本），并调用 `ctx.sidebarRight.openTab(CONFLICT_DRAFT_KIND, { replaceTab: currentTabId, params: { conflictId } })` 在同一 Tab 槽位原子替换为独立「冲突草稿 Tab」。原 `dsh-resource://file/...` 槽位立即释放，用户在冲突草稿顶栏同行点击「打开原文件」或从左侧文件树重开该文件时，均可打开全新干净的真实文件 Tab 并独立共存。
- **P-011（独立左右分栏可编辑 Diff Tab）**：注册 `CONFLICT_DIFF_KIND` 自定义 Tab 类型，左侧为只读 CodeMirror 6（草稿，红底标示变更/删除行），右侧为可编辑 CodeMirror 6（最新磁盘真实文件，绿底标示差异行，120ms 防抖增量刷新高亮），顶栏同行提供「采纳草稿覆盖」、按需「保存」图标（及 `Ctrl/Cmd+S`）与「打开原文件」，保存直接落盘至真实文件并同步更新冲突状态。

### Phase 9 技术决策 (验收修订 v3, D-017 – D-018)

- **P-012（`loading: 'renderer'` 彻底消除编辑与保存 loading）**：向宿主 `ctx.documentPreviews` 注册两套 `loading: 'renderer'` 正文渲染器——`EDITABLE_TEXT_RENDERER_ID`（`priority: 'extension'`，匹配 `.txt`、`.yaml`、`.ts`、`.json` 等常规文本文件）与 `EDITABLE_RICH_SOURCE_RENDERER_ID`（`priority: 'builtin'`，匹配 `.md`/`.html`/`.svg`/`.csv`/`.tsv`，排在宿主富预览之后供顶栏一键直切切换），并保留 `CODE_BODY_ID` / `PLAIN_BODY_ID` 覆盖与 CSS 兜底隐藏 `[data-document-loading]`。在 `renderer` 模式下，宿主 `TextPreview` 永不触发 `reloadPages()`、永不展示 `LoadingIndicator`、永不卸载编辑器，仅递增 `content.revision` 通知变更；当内容未变化时 `Ctrl/Cmd+S` 静默无操作。
- **P-013（移除顶栏冲突文案与自动切 Tab，保留干净编辑态）**：删除 `CONFLICT_DRAFT_KIND` 及正文顶栏「磁盘已变更」「对比 Diff」提示。编辑期间磁盘外部变更时，存储层保留用户 `draftText`、更新 `diskText` / `diskVersion` 并在 `baseVersion` 不一致时记录冲突标记，绝不覆盖草稿、绝不切换 Tab。
- **P-014（全入口统一保存管线与冲突弹窗）**：建立统一的 `requestUnifiedSave` 入口，被 `Ctrl/Cmd+S`、工具栏保存图标、「保存更改」弹窗的「保存并关闭」及 Diff 右侧保存共同调用。无改动静默放行；无冲突直接写盘并同步最新基线；存在冲突（本地版本偏离或服务端 `409`）时统一弹出冲突说明弹窗，提供「取消」「覆盖」「打开 Diff」三个按钮：选「覆盖」强制落盘（如来自「保存并关闭」则随后关闭 Tab），选「打开 Diff」保持原编辑 Tab 不动并直接在当前右侧面板打开聚焦独立 `CONFLICT_DIFF_KIND` Tab（不分栏，D-017）。
- **P-015（Diff 左侧 CodeMirror 6 原生 Gutter 向右箭头整行替换）**：升级 `line-diff.ts` 输出对齐差异块 `hunks` 与 `applyLeftLineToRight` 纯函数；在 Diff 左侧只读 CodeMirror 6 实例挂载原生 `gutter`（`GutterMarker`），为每一处差异行渲染紧凑 `→` 按钮（随折行与滚动像素级对齐），点击通过正常 CodeMirror 事务将左侧对应行替换或插入到右侧可编辑真实文件（天然支持 `Ctrl/Cmd+Z` 撤销，D-018），右侧保存继续走 `requestUnifiedSave`。

### Phase 10 技术决策 (验收修订 v4)

- **P-016（Diff 向右箭头移至差异行右侧边缘）**：将左侧 Diff 的 `→` 替换按钮由左侧 `gutter` 改为 CodeMirror 6 行尾 `Decoration.widget`（`side: 1`），通过 `.cm-line.dsh-sft-diff-removed { position: relative; padding-right: 28px; }` 与右边缘绝对定位（`right: 4px`）将其紧贴左右分栏中缝显示。
- **P-017（「保存并关闭」转冲突弹窗原地过渡零闪烁）**：点击「保存并关闭」时保持模态遮罩容器与 React `Root` 挂载不卸载，先置 `busy = true` 执行 `requestUnifiedSave`，若返回冲突则原地把 `modalState` 切换为 `conflict` 并复用同一遮罩 DOM 节点刷新卡片内容，彻底消除遮罩闪退重现。
- **P-018（切渲染态直接实时渲染未保存临时草稿）**：在 `EditableDocumentBody` 内新增 `previewDraft` 视图态并保持 CodeMirror 容器挂载（隐藏而不销毁，保留光标与 `Ctrl+Z` 撤销栈）；存在未保存草稿时点击顶栏渲染按钮直接派发 `TOGGLE_DRAFT_PREVIEW_EVENT` 原地切换渲染：`.md`/`.markdown` 直接复用 `@deepseek-ai/dsh-client-ui-primitives` 的 `MarkdownText`，`.html`/`.htm` 使用沙箱 `iframe srcDoc`，`.svg` 使用安全 `data:` 图像预览，`.csv`/`.tsv` 渲染轻量表格；渲染临时草稿期间顶栏按钮高亮激活、Tab 实心圆保持点亮并支持 `Ctrl/Cmd+S` 统一保存。

### Phase 11 技术决策 (验收修订 v5)

- **P-019（Diff 向右箭头独立操作列与正文字号一致）**：在左侧只读 CodeMirror 6 实例通过 `ViewPlugin` 在 `.cm-scroller` 内紧跟 `.cm-content` 之后挂载独立 flex 列 `.dsh-sft-diff-arrow-col`（位于红色 `.dsh-sft-diff-removed` 背景之外），基于 `view.documentTop - colRect.top + view.lineBlockAt(from).top` 亚像素精确对齐每处差异行的 `top` 与 `height`，随 `.cm-scroller` 原生同步滚动；按钮设置 `font-size: inherit` 确保字号与编辑器正文完全一致并随全局字号设置联动。
- **P-020（原编辑 Tab 与 Diff 左侧实时联动）**：在 `SidebarDraftStore` 中新增 `syncDiffDraftForAddress`，当原编辑 Tab 触发 `updateDraftText` / `discardDraft` / `saveDraft` / `verifyDiskNow` 改变草稿内容时，实时更新同地址活跃 `DiffRecord.draftText` 并通知订阅者，Diff 左侧文本、差异高亮与独立列箭头即时联动刷新。

**Structure Decision**: 沿用仓库「一行一目录 + 前端按块拆分」既定结构，宿主逻辑位于 `src/sidebar-file-tools/`，前端模块位于 `src/client/sidebar-file-tools/`，行元数据与图标位于 `rows/sidebar-file-tools/`，与 `official-features`、`sweeper`、`compaction-config` 等现有行保持一致。

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| 规格与计划审查采用 `Waived` 自主推进 | 用户要求：「后续自行推进 等我验收」 | 遵循宪章 Governance 优先级（用户明确要求高于中间人工停顿），全部规格决策已先在 clarify 确认，完整设计文档与检查项均照常落盘供验收审查 |

