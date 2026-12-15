---
description: "Task list for 右侧文件栏增强 (049-enhance-sidebar-files)"
---

# Tasks: 右侧文件栏增强

**Input**: Design documents from `/specs/049-enhance-sidebar-files/`

**Prerequisites**: `plan.md` (Waived), `spec.md` (Waived), `research.md`, `data-model.md`, `contracts/http-routes.md`, `quickstart.md`

**Commit Rule**: 每个阶段对应一个独立 commit，并在提交前通过 `pnpm format && pnpm check`。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件，无未完成依赖）
- **[Story]**: 对应规格中的用户故事编号（`[US1]` 至 `[US5]`）

---

## Phase 1: Setup (依赖与构建入口配置)

**Purpose**: 安装 CodeMirror 6 编辑器与常用语言依赖并配置打包入口

- [X] T001 在 `package.json` 添加 CodeMirror 6 与 `@lezer/highlight` 依赖（`@codemirror/state`、`@codemirror/view`、`@codemirror/commands`、`@codemirror/search`、`@codemirror/language`、`@lezer/highlight` 及常用 `@codemirror/lang-*` 语言包），运行 `pnpm install` 并验证 `pnpm peers check` 无 peer 冲突
- [X] T002 在 `tsdown.config.ts` 的宿主构建 `entry` 新增 `'sidebar-file-tools': 'src/sidebar-file-tools/index.ts'`，并确认浏览器构建将 CodeMirror 内联进 `dist/client.js`

**Checkpoint**: 依赖安装与构建配置就绪，进入 Phase 2

---

## Phase 2: Foundational (功能行声明、元数据图标与宿主配置/文件读写服务)

**Purpose**: 建立功能行注册骨架、风格一致图标、状态路由纳管与宿主 HTTP 路由（`config` 与 `file`）

- [X] T003 [P] [US5] 新增 36×36 风格一致行图标 `rows/sidebar-file-tools/icon.svg`（蓝紫渐变主体 + 青绿渐变右下角徽章 + 白色圆头线条 + `<title>` + `role="img"`）
- [X] T004 [P] [US5] 新增中英文行元数据 `rows/sidebar-file-tools/locale/zh.json` 与 `rows/sidebar-file-tools/locale/en.json`（标题分别为「右侧文件栏增强」与 `Sidebar file tools`，不含括号与破折号）
- [X] T005 [P] 更新 `package.json` 导出（`./sidebar-file-tools`、`./sidebar-file-tools/locale/*.json`、`./sidebar-file-tools/icon`）、`cordis.patch.yml` 新增默认启用的 `id: sidebar-file-tools` 行、`src/rows.ts` 新增行 id 与路由常量、`src/row-status.ts` 纳管 `sidebarFileTools`
- [X] T006 [P] 在 `src/sidebar-file-tools/config.ts` 实现字号配置服务与路由：`fontSize` 校验（`null` 或 `[10, 28]` 整数）、读取当前生效配置与通过宿主 `configEditor.edit()` 持久化/恢复默认
- [X] T007 [P] 在 `src/sidebar-file-tools/file-io.ts` 实现任意宿主可读文本文件全量读取与手动保存服务：复用 `ctx.workspaceFiles.scopeOf` 与 `ctx.fs`（`resolve` / `stat` / `readText` / `writeText` 配合 `replaceIfVersion`），单文件上限 `4 MiB`，拒绝二进制与非普通文件，409 返回版本冲突
- [X] T008 在 `src/sidebar-file-tools/index.ts` 注册 `GET`/`POST /api/dsh-practical-tools/sidebar-file-tools/config` 与 `GET`/`POST /api/dsh-practical-tools/sidebar-file-tools/file` 路由，行停用时经 `ctx.effect` 自动卸载
- [X] T009 更新 `tests/metadata.test.ts` 与 `tests/row-status.test.ts`，并新增 `tests/sidebar-file-tools-host.test.ts` 覆盖字号读写校验、任意路径读写、4 MiB 上限、二进制拒绝、409 冲突与 `force` 覆盖

**Checkpoint**: 宿主行与全部 HTTP 契约测试通过

---

## Phase 3: User Story 1 - 默认显示隐藏项与隐藏文件夹透明度 (Priority: P1)

**Goal**: 未手动关闭的工作区默认显示 `.` 开头条目并尊重单工作区手动关闭，仅 `.` 开头隐藏文件夹呈现 `0.55` 透明度且悬停/选中恢复 `1.0`

**Independent Test**: 单测验证 `localStorage` 预置、真实点击记录手动关闭、程序化开启未配置工作区、仅隐藏文件夹标记 `data-dsh-sft-hidden-dir` 而不影响隐藏文件与嵌套常规目录、停用完全卸载

- [X] T010 [P] [US1] 在 `src/client/sidebar-file-tools/hidden-files.ts` 实现隐藏项自动开启控制器、真实点击手动关闭记忆（`dsh.practical-tools.sft.manual-hidden-off.v1`）、`MutationObserver` 隐藏文件夹末段判定与样式注入/卸载
- [X] T011 [US1] 在 `src/client/sidebar-file-tools/index.tsx` 建立子插件装配入口并接入 `hidden-files.ts`，在 `src/client/status.ts` 纳管 `sidebarFileTools` 子插件热装卸
- [X] T012 [US1] 新增 `tests/client-sidebar-file-tools.test.ts` 覆盖 US1 隐藏项默认开启、手动关闭保留、隐藏文件夹透明度精准标记及停用清理

**Checkpoint**: User Story 1 独立可用并通过单测

---

## Phase 4: User Story 2 & 3 - 文本二态预览、手动保存编辑与保留宿主代码搜索 (Priority: P1)

**Goal**: 文本文件仅区分预览态与编辑态（移除纯文本选项，无预览态文本直接进入带行号代码编辑态），支持任意可读文本文件手动保存、放弃修改、未保存切视图提醒、外部变更与冲突保护，并保持宿主「代码」视图原有搜索能力不变

**Independent Test**: 单测验证 `code` 与 `text` 槽位以 `priority: -2` 注册、视图菜单过滤逻辑、CodeMirror 编辑器挂载与搜索面板保留、手动保存/`Ctrl+S`/放弃修改/409 冲突与外部修改不覆盖草稿

- [X] T013 [P] [US2] [US3] 在 `src/client/sidebar-file-tools/editor-engine.ts` 封装 CodeMirror 6 编辑器：行号、多语言按扩展名高亮、`classHighlighter` + `tok-function` 主题类名、折行切换、行定位与滚动恢复、`Ctrl/Cmd+S` 绑定、以及与宿主「代码」视图一致的 `search({ top: true })` 与 `openSearchPanel`
- [X] T014 [P] [US2] 在 `src/client/locales.ts` 新增 `sidebarFileTools.*` 中英文前端字典键（不含括号或破折号）
- [X] T015 [US2] [US3] 在 `src/client/sidebar-file-tools/editable-document.tsx` 实现二态可编辑文档组件与视图菜单协调器：全量加载、未保存标记、手动保存与放弃修改、外部版本变化不静默覆盖草稿、409 冲突横幅（重新加载 / 覆盖保存）、未保存切换视图提醒、隐藏无预览态文件菜单按钮与三项菜单中的「纯文本」项
- [X] T016 [US2] [US3] 在 `src/client/sidebar-file-tools/index.tsx` 以 `priority: -2` 将可编辑文档组件注册到 `sidebar.right.tab.document` 的 `code` 与 `text` 两个键，并接入视图菜单协调器
- [X] T017 [US2] [US3] 在 `tests/client-sidebar-file-tools.test.ts` 补充 US2 与 US3 单测（槽位双键覆盖、视图菜单过滤、手动保存/放弃/冲突/未保存切视图提醒与查找面板唤起）

**Checkpoint**: User Story 2 与 3 独立可用并通过单测

---

## Phase 5: User Story 4 & 5 - 插件配置页字号设置 (Priority: P2)

**Goal**: 仅在「右侧文件栏增强」插件行配置页中调节、持久化并恢复默认字号，实时作用于右侧文本预览与编辑正文且不影响文件树，预览页顶栏保持无字号按钮

**Independent Test**: 单测验证配置面板读写/校验/保存/恢复默认/只读降级，验证注入的字号 CSS 仅覆盖 `[data-textpreview-body]` 与编辑器正文且在 `null` 或停用时彻底移除

- [X] T018 [P] [US4] 在 `src/client/sidebar-file-tools/font-size.ts` 实现字号配置客户端 API、共享订阅态与 `<style id="dsh-sft-font-size">` 样式注入/移除（仅作用于右侧文本预览与编辑正文）
- [X] T019 [P] [US4] [US5] 在 `src/client/sidebar-file-tools/config-panel.tsx` 实现 `plugins.row.config` 字号配置面板（键 `dsh-plugin-practical-tool-bundle#sidebar-file-tools`，支持 `10` 至 `28` px 输入与步进、保存、恢复默认与只读提示）
- [X] T020 [US4] 在 `src/client/sidebar-file-tools/index.tsx` 挂载字号样式控制器与 `plugins.row.config` 配置面板
- [X] T021 [US4] 在 `tests/client-sidebar-file-tools.test.ts` 补充 US4 配置面板与字号样式作用域及卸载单测

**Checkpoint**: 全部 5 个 User Stories 实现完成且所有代码单测通过

---

## Phase 6: Polish, 文档同步、构建打包与实机端到端验证

**Purpose**: 同步归属文档与变更日志、通过全量质量门禁与打包测试，并在真实 DSH 宿主上完成浏览器端到端验证

- [X] T022 [P] 更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与 `CHANGELOG.md`（遵循宪章原则 III 单一归属与无括号/破折号约束）
- [X] T023 检查并同步 `tests/package-pack.test.ts`（如需），运行 `pnpm format && pnpm check && pnpm build && pnpm peers check` 并确认全部通过
- [X] T024 在真实 DSH 宿主与 Playwright 浏览器中按 `quickstart.md` 逐项验证全部验收场景（含插件行图标、隐藏项默认显示与手动关闭、隐藏文件夹 `0.55` 透明度与悬停恢复、`.md` 二态与 `.yaml` 直进编辑态、手动保存与冲突保护、代码查找、配置页字号调节及停用卸载），零控制台报错

---

## Phase 7: UI 原生对齐与渲染名称一键直切 (D-011, D-012)

**Goal**: 将编辑正文 UI 100% 对齐 DSH 原版 `SourcePreview`（复用平台图标/Tooltip、无边框极简顶栏、无边框行号槽、`--shiki-token-*` 语法配色与右上角悬浮查找卡片，干净态隐藏保存控件、脏态在查找图标左侧以同风格浮现保存/放弃图标），并将有渲染预览态文件的顶栏下拉菜单改为「Markdown」等渲染名称一键直切按钮（渲染态加粗高亮、未渲染态普通字重次级色、无下拉菜单）

- [X] T025 更新 `tsdown.config.ts` 将 `@deepseek-ai/dsh-client-ui-primitives/client` 加入 `PLATFORM_MODULES`，同步 `tests/support/primitives.ts` 与 `tests/client-bundle.test.ts` 的平台模块映射与桩
- [X] T026 更新 `src/client/sidebar-file-tools/editor-engine.ts` 移除多余的当前行高亮扩展，保持与 DSH `SourcePreview` 一致的轻量编辑体验与原生查找面板
- [X] T027 重构 `src/client/sidebar-file-tools/editable-document.tsx`：复用 `@deepseek-ai/dsh-client-ui-primitives/client` 的 `Tooltip`、`writeClipboard` 与原生图标；完整对齐 DSH `SourceBody.module.css` 与 `--shiki-token-*` 语法高亮及右上角悬浮查找卡片；实现 D-011（干净态仅保留查找与复制图标，脏态在查找图标左侧浮现未保存指示、放弃修改与保存图标，保存成功短暂切为勾选图标）与 D-012（顶栏渲染名称按钮渲染态加粗高亮、一键静默直切未渲染编辑态与渲染态且不展示下拉菜单）
- [X] T028 更新 `tests/client-sidebar-file-tools.test.ts` 覆盖渲染名称直切状态标记、原生 `--shiki-token-*` 与悬浮查找卡片 CSS 断言
- [X] T029 运行 `pnpm format && pnpm full-check && pnpm peers check` 确认全量单测、打包契约与 peer 依赖零问题
- [X] T030 将新产物热更新/应用到 `127.0.0.1:3218` (`rdt-049-manual`) 实机现场，执行 Playwright 端到端验收全部新 UI 与直切交互，并保留运行现场等待用户人工验收

---

## Phase 8: VS Code 风格未保存实心圆、草稿防丢、关闭确认与冲突分离 Diff 模型 (D-013–D-016)

**Goal**: 彻底修复编辑期间外部修改磁盘导致草稿丢失的缺陷；改用模块级 `DraftStore` 与实时按内容脏判，在顶部 Tab 文件图标左侧原生渲染实心圆并删除正文顶栏的「未保存」「放弃修改」「撤销」按钮；为关闭未保存 Tab 与关闭浏览器页面增加二次确认；外部修改引发冲突时在顶栏同行左侧内联提示且自动将当前 Tab 转为独立「冲突草稿 Tab」（释放原文件 Tab 供随时另开最新真实文件），并支持打开左右分栏可编辑「Diff Tab」对比修改并保存到实际磁盘文件，确保无闪烁、无布局跳变与无性能问题。

- [X] T031 新增 `src/client/sidebar-file-tools/draft-store.ts` 与 `src/client/sidebar-file-tools/line-diff.ts`：实现跨卸载持久化的 `DraftStore`（按地址索引草稿/磁盘文本/版本/冲突快照、O(1) 实时按内容脏判、150ms 防抖单飞磁盘核验）与零依赖高性能逐行 Diff 计算
- [X] T032 扩展 `src/client/sidebar-file-tools/editor-engine.ts` 支持 CodeMirror 6 逐行 Diff 高亮装饰（`setDiffLines`）与无抖动只读/可编辑配置，补充 `tests/support/primitives.ts` 与 `tests/client-bundle.test.ts` 的 `FileTypeIcon` / `classifyFileType` 桩
- [X] T033 新增 `src/client/sidebar-file-tools/tab-title-and-close.tsx`：以 `priority: -2` 覆盖 `sidebar.right.pane.tab.title` 在文件图标左侧渲染实时未保存实心圆；拦截 `[data-dockkit-tab-close]` 与中键关闭弹出 DSH 风格三选一确认弹窗（保存并关闭 / 不保存 / 取消），并注册 `beforeunload` 离开确认
- [X] T034 新增 `src/client/sidebar-file-tools/conflict-tabs.tsx`：向 `ctx.sidebarRightTabs` 注册独立 `dsh-sft-conflict-draft`（冲突草稿 Tab，顶栏同行内联「磁盘已变更」「对比 Diff」「打开原文件」与保存/查找/复制）与 `dsh-sft-conflict-diff`（左右分栏 Diff Tab，左只读草稿、右可编辑最新磁盘真实文件 + 120ms 防抖逐行差异高亮 + 一键「采纳草稿覆盖」+ 手动保存落盘）
- [X] T035 重构 `src/client/sidebar-file-tools/editable-document.tsx`、`src/client/sidebar-file-tools/index.ts` 与 `src/client/locales.ts`：接入 `DraftStore` 杜绝重挂丢稿与闪烁；删除正文顶栏「未保存」文字与「放弃修改」按钮，仅在脏态于查找图标左侧保留轻量「保存」图标；冲突时自动调用 `replaceTab` 转为冲突草稿 Tab 并释放原文件 Tab；渲染切回未保存提示改为顶栏同行轻量提示（不弹窗、不新开一行）；补全中英文词条
- [X] T036 补充专项单元测试 `tests/client-sidebar-file-tools.test.ts`：重点覆盖跨重挂草稿不丢失、外部修改并发与单飞防抖、实时按内容脏判（改回一致自动消脏）、逐行 Diff 准确性与大文本性能基准、冲突提升与清除状态机、无冗余按钮与同行布局样式断言
- [X] T037 运行 `pnpm format && pnpm full-check && pnpm peers check` 确认全量单测、构建打包与 peer 依赖全部通过
- [X] T038 在 `127.0.0.1:3218` (`rdt-049-manual`) 实机现场执行 Playwright 重点端到端验收：实时 Tab 实心圆亮灭、无未保存/放弃按钮、关闭未保存 Tab 二次确认弹窗（取消 / 不保存 / 保存并关闭）、编辑中外部多次修改磁盘 100% 保稿且无闪烁跳变并自动转为冲突草稿 Tab、顶栏同行左侧内联冲突操作、打开独立左右分栏 Diff Tab 修改并保存到真实文件、同时另开全新干净的原始文件 Tab 共存，零控制台报错并保留运行现场
- [X] T039 更新文档（`README.md`、`docs/how-it-works.md`、`CHANGELOG.md`）并完成 Phase 8 独立 commit，保持工作区与主检出干净且 `127.0.0.1:3218` 常驻运行

---

## Phase 9: 零 Loading 渲染器、统一保存冲突弹窗与 Diff 向右整行替换 (验收修订 v3, D-017–D-018)

**Goal**: 通过 `ctx.documentPreviews` 的 `loading: 'renderer'` 模式彻底消除编辑与 `Ctrl+S` 保存时的宿主 `loading` 闪烁；移除顶栏「磁盘已变更」「对比 Diff」提示与自动冲突草稿 Tab 切换；将 `Ctrl/Cmd+S`、保存图标、「保存更改」弹窗的「保存并关闭」及 Diff 保存全部收敛到同一保存管线，冲突时统一呼出「取消 / 覆盖 / 打开 Diff」弹窗；「打开 Diff」保持原 Tab 不动直接新开独立 Diff Tab（不分栏）；Diff 左侧差异行通过 CodeMirror 6 原生 Gutter 提供 VS Code 风格向右箭头（`→`）整行替换并支持 `Ctrl/Cmd+Z` 撤销。

- [X] T040 升级 `src/client/sidebar-file-tools/line-diff.ts`：补充对齐差异块 `hunks` 计算与 `applyLeftLineToRight` 整行替换/插入纯函数
- [X] T041 升级 `src/client/sidebar-file-tools/draft-store.ts`：移除自动提升冲突草稿 Tab 逻辑，区分 `baseVersion` 与 `diskVersion` 精确识别外部磁盘冲突；提供统一的 `prepareDiffSnapshot`、`syncDiskFromExternalSave` 与统一保存冲突返回结构；内容无变化时保存直接静默 noop
- [X] T042 升级 `src/client/sidebar-file-tools/editor-engine.ts`：新增 CodeMirror 6 原生差异操作槽（`setDiffApplyLines` + `GutterMarker` 渲染 `→` 按钮）与可撤销程序替换（`replaceDocAsUserEdit`，支持 `Ctrl/Cmd+Z` 撤销）
- [X] T043 重构 `src/client/sidebar-file-tools/tab-title-and-close.tsx`：删除 `CONFLICT_DRAFT_KIND` 死代码，新增统一保存协调器 `requestUnifiedSave` 与冲突说明弹窗（`取消` / `覆盖` / `打开 Diff`），将「保存更改」弹窗的「保存并关闭」、编辑器保存与 Diff 保存全部接入同一路径
- [X] T044 重构 `src/client/sidebar-file-tools/conflict-tabs.tsx`：移除冲突草稿 Tab 组件，升级 Diff Tab 为左侧带 `→` 整行替换箭头的只读草稿 + 右侧可编辑真实磁盘文件（走 `requestUnifiedSave` 统一保存，保存成功后同步原 Tab 磁盘基线）
- [X] T045 升级 `src/client/sidebar-file-tools/editable-document.tsx`、`src/client/sidebar-file-tools/index.tsx` 与 `src/client/locales.ts`：注册 `ctx.documentPreviews` 的 `loading: 'renderer'` 正文渲染器（常规文本 `extension` + 富预览源码 `builtin`）消除全部 `loading` 闪烁，接入 `content.revision` / `content.loaded` 与 `requestUnifiedSave`，补全冲突弹窗与 Diff 箭头中英文词条
- [X] T046 补充专项单元测试 `tests/client-sidebar-file-tools.test.ts`：覆盖无改动静默保存、外部变更不丢稿且不自动切 Tab、保存冲突弹窗三分支、Diff `computeLineDiffHunks` 与 `applyLeftLineToRight`（替换/插入/删除对齐）以及 `loading: 'renderer'` 渲染器注册与卸载
- [X] T047 运行 `pnpm format && pnpm full-check && pnpm peers check` 确认全量单测、打包与 peer 依赖通过
- [X] T048 在 `127.0.0.1:3218` (`rdt-049-manual`) 实机现场执行 Playwright 重点验收：`.txt` 与 `.md` 编辑中外部改写磁盘及 `Ctrl+S` 全程 0 次出现 `[data-document-loading]`；无「磁盘已变更」「对比 Diff」提示；`Ctrl+S` / 保存图标 / 「保存并关闭」遇冲突全部弹出「取消 / 覆盖 / 打开 Diff」弹窗；「打开 Diff」直接新开独立 Tab（不分栏、原 Tab 保留）；点击左侧 `→` 箭头整行替换到右侧并可 `Ctrl+Z` 撤销再保存落盘；同步文档并提交 Phase 9，保留运行现场

---

## Phase 10: Diff 箭头行右侧对齐、冲突弹窗原地零闪烁与未保存临时草稿直接渲染 (验收修订 v4)

**Goal**: 将 Diff 左侧差异行的 `→` 整行替换按钮移至行右侧边缘紧贴中缝；修复「保存并关闭」进入冲突弹窗时的遮罩闪烁；允许存在未保存修改时点击顶栏「Markdown / HTML / SVG / CSV」按钮直接实时渲染编辑中的临时草稿内容，不拦截、不要求保存。

- [X] T049 调整 `src/client/sidebar-file-tools/editor-engine.ts` 与 `src/client/sidebar-file-tools/conflict-tabs.tsx`：将 Diff `→` 替换按钮由左侧 `gutter` 改为差异行行尾 `Decoration.widget` 并定位在行右侧边缘紧贴分栏中缝
- [X] T050 修复 `src/client/sidebar-file-tools/tab-title-and-close.tsx`：「保存并关闭」调用 `runUnifiedSave` 期间保持同一模态遮罩容器与 React `Root` 挂载不卸载，遇冲突时原地平滑切换为「保存冲突」弹窗内容，彻底消除闪烁
- [X] T051 新增 `src/client/sidebar-file-tools/draft-preview.tsx` 并更新 `src/client/sidebar-file-tools/editable-document.tsx`、`tests/support/primitives.ts`、`tests/client-bundle.test.ts`：未保存态点击顶栏渲染按钮不再拦截，直接在组件内原地渲染编辑中的临时草稿（Markdown 复用宿主 `MarkdownText`，支持 HTML/SVG/CSV/TSV），保持 CodeMirror 撤销栈、Tab 实心圆与 `Ctrl/Cmd+S` 统一保存
- [X] T052 更新 `tests/client-sidebar-file-tools.test.ts` 覆盖临时草稿解析渲染、渲染按钮激活态标记与右侧箭头样式断言
- [X] T053 运行 `pnpm format && pnpm full-check && pnpm peers check` 确认全量单测、打包与 peer 依赖通过
- [X] T054 在 `127.0.0.1:3218` (`rdt-049-manual`) 实机现场执行 Playwright 验收：Diff `→` 箭头位于左侧差异行右侧边缘、「保存并关闭」转冲突弹窗同一遮罩 DOM 节点不卸载零闪烁、编辑 `README.md` 后不保存直接点「Markdown」即时渲染出未保存新标题且 Tab 实心圆仍亮、再点「Markdown」无损切回编辑态；提交 Phase 10 并保留运行现场

---

## Phase 11: Diff 箭头独立列、正文字号一致与左侧草稿实时联动 (验收修订 v5)

**Goal**: 将 Diff 左侧的 `→` 整行替换按钮移出红色差异块、放入紧贴内容区右侧的独立列中并与编辑器正文保持完全相同的字号；原编辑 Tab 修改内容时，同地址已打开 Diff Tab 的左侧草稿、差异高亮与箭头实时跟随更新。

- [X] T055 升级 `src/client/sidebar-file-tools/editor-engine.ts` 与 `src/client/sidebar-file-tools/conflict-tabs.tsx`：在 `.cm-scroller` 内紧跟 `.cm-content` 之后挂载独立 flex 操作列 `.dsh-sft-diff-arrow-col`（位于红色差异块外侧），以 `view.lineBlockAt` 精确垂直对齐每处差异行，按钮字号继承编辑器正文字号（`font-size: inherit`）
- [X] T056 升级 `src/client/sidebar-file-tools/draft-store.ts`：在 `updateDraftText` / `discardDraft` / `saveDraft` / `verifyDiskNow` 变更草稿内容时实时同步更新同地址活跃 `DiffRecord.draftText`
- [X] T057 更新 `tests/client-sidebar-file-tools.test.ts`：补充原 Tab 修改草稿实时同步 Diff 左侧与独立列/字号继承样式断言
- [X] T058 运行 `pnpm format && pnpm full-check && pnpm peers check` 确认全量单测、打包与 peer 依赖通过
- [X] T059 在 `127.0.0.1:3218` (`rdt-049-manual`) 实机现场执行 Playwright 验收：实测 `→` 按钮不在红色 `.dsh-sft-diff-removed` 内且位于独立列（`arrowRect.left >= contentRect.right - 1`）、`getComputedStyle(arrow).fontSize === getComputedStyle(cmContent).fontSize`、切回原 Tab 追加新行后切回 Diff 左侧立即出现新行与新 `→` 按钮；提交 Phase 11 并保留运行现场

---

## Dependencies & Execution Order

- **Phase 1** → **Phase 2** → **Phase 3 (US1)** → **Phase 4 (US2 & US3)** → **Phase 5 (US4 & US5)** → **Phase 6 (Polish & Real-Device Verification)**
- Phase 2 内部 `T003`、`T004`、`T005`、`T006`、`T007` 可并行；Phase 4 内部 `T013`、`T014` 可并行；Phase 5 内部 `T018`、`T019` 可并行。
