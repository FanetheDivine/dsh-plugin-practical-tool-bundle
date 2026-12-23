---
description: "Task list for folder tab header sync, directory search, and Ctrl+F shortcut"
---

# Tasks: 插件文件夹 Tab 与原生文件 Tab 顶部路径栏能力同步及 Ctrl+F 搜索

**Input**: Design documents from `specs/096-folder-tab-header-sync/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/dir-search-api.md`, `quickstart.md`

**Organization**: 按基础准备、三个独立可验收的用户故事（US1 → US2 → US3）与文档验证收尾分阶段推进。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 不同文件且无前置依赖，可并行执行
- **[Story]**: 所属用户故事（`US1`、`US2`、`US3`）

---

## Phase 1: Foundational (Shared Locales, API Helpers & Test Support)

**Purpose**: 补齐前端中英文字典、请求中止与刷新通知去重保护以及纯 Node 测试原语桩，为全部用户故事提供基础。

- [X] T001 在 `src/client/locales.ts` 中新增目录搜索栏、搜索设置弹窗与外部应用打开按钮的中英文词条（对齐 DSH 原生文案，保持 `zh` 与 `en` 键集一致）
- [X] T002 [P] 在 `src/client/sidebar-file-tools/file-ops-api.ts` 新增 `OpsSearchMatch`、`OpsSearchSuccess`、`OpsSearchParams` 类型与 `postJson` 中止信号支持，并更新 `notifyFileTreeChanged` 跳过 `[data-dsh-sft-dir-reload]` 避免目录浏览 Tab 重复刷新
- [X] T003 [P] 在 `tests/support/primitives.ts` 补齐 `Menu`、`StateDot` 与目录搜索/外部打开所需原生图标的非 DOM 测试占位导出

**Checkpoint**: 路由常量、词条与搜索请求客户端就绪，开始各用户故事实施。

---

## Phase 2: User Story 1 - 插件文件夹 Tab 顶栏对齐原生文件 Tab 并移除返回工作区 (Priority: P1) 🎯 MVP

**Goal**: 移除插件文件夹 Tab「返回工作区」按钮，新增对接宿主 `open-in-app` 的外部应用打开拆分按钮，对齐顶栏布局、图标与间距规范。

**Independent Test**: 单测验证外部应用目录解析与偏好回退；在隔离实机 DSH 中核对顶栏按钮顺序、无返回工作区按钮、刷新静默重读与外部应用打开拆分按钮行为。

### Tests for User Story 1

- [X] T004 [US1] 在 `tests/client-dir-search-and-shortcuts.test.ts` 新增外部应用目录解析与偏好存储纯函数边界单测（覆盖 `resolveOpenInAppCatalog`、`readOpenInAppChoice`、`writeOpenInAppChoice` 的未知应用过滤、空列表、有效偏好命中、失效偏好回退与存储异常）

### Implementation for User Story 1

- [X] T005 [US1] 新建 `src/client/sidebar-file-tools/dir-open-in-app.tsx` 实现 `resolveOpenInAppCatalog`、`readOpenInAppChoice`、`writeOpenInAppChoice` 与 `DirOpenInAppAction` 拆分按钮组件（遵循 `data-model.md` 的 `OpenInAppCatalog.apps` 与 `OpenInAppCatalog.preferred`，对接 `GET open-in-app/apps`、`GET open-in-app/icon/<id>`、`POST open-in-app/open` 与共享 `localStorage['dsh.open-in-app.choice']`）
- [X] T006 [US1] 更新 `src/client/sidebar-file-tools/dir-browser-tab.tsx`、`src/client/sidebar-file-tools/index.tsx` 与 `src/client/locales.ts`：移除 `showBackHome`/`backToWorkspace`、`data-dsh-sft-dir-home` 按钮、对应词条与无用图标导入，接入 `DirOpenInAppAction` 与外部打开错误通知回调，同步顶栏 `DIR_BROWSER_CSS` 布局与 `data-files-reload` 属性

**Checkpoint**: US1 顶栏对齐与外部应用打开独立可测，通过 `pnpm format && pnpm check`。

---

## Phase 3: User Story 2 - 插件文件夹 Tab 支持与原生一致的目录内文件搜索 (Priority: P1)

**Goal**: 实现后端任意可读目录递归搜索路由，并在插件文件夹 Tab 集成与 DSH 原生一致的搜索切换按钮、搜索栏、搜索设置弹窗、隐藏项开关与高亮结果树，支持刷新联动与切 Tab 状态保持。

**Independent Test**: 纯 Node 单测覆盖后端 `.gitignore`/排除规则/大小写不敏感匹配/截断/不完整/错误分支与前端搜索模型/结果树构造；隔离实机验证工作区子目录与工作区外目录搜索全链路。

### Tests for User Story 2

- [ ] T007 [P] [US2] 在 `tests/sidebar-file-ops-host.test.ts` 扩充后端目录搜索与 `POST /ops/search` 路由测试（隔离临时目录覆盖文件名与带 `/` 相对路径匹配、大小写不敏感、`includeHidden`、`respectGitignore` 与祖先/否定 `.gitignore`、`excludedPaths` 名称与相对路径剪枝、VCS 跳过、`maxResults` 截断、`maxEntries` 不完整、`AbortSignal` 取消、非法路径/空查询/不存在目录/文件目标错误响应与路由注销）
- [ ] T008 [P] [US2] 在 `tests/client-dir-search-and-shortcuts.test.ts` 扩充 `dir-search-model.ts` 纯逻辑边界单测（覆盖 `normalizeRulePath`、`addRule`、`removeRule`、`setRuleEnabled`、`enabledPaths`、`isDefaultRules`、`readDirSearchPreferences`、`writeDirSearchPreferences`、`buildDirSearchTree`、`resolveEmptyHintKey`）

### Implementation for User Story 2

- [ ] T009 [P] [US2] 新建 `src/sidebar-file-tools/dir-search.ts` 实现纯 Node 递归目录搜索、`compileGitignorePattern`/`parseGitignoreFile`/`matchGitignoreRules` 与 `isExcludedRelativePath`（严格校验并输出 `data-model.md` 的 `DirectorySearchRequest.path`、`DirectorySearchRequest.query`、`DirectorySearchRequest.excludedPaths`、`DirectorySearchRequest.includeHidden`、`DirectorySearchRequest.respectGitignore` 与 `DirectorySearchResult.path`、`DirectorySearchResult.matches`、`DirectorySearchResult.truncated`、`DirectorySearchResult.incomplete`）
- [ ] T010 [P] [US2] 新建 `src/client/sidebar-file-tools/dir-search-model.ts` 实现排除规则操作、偏好持久化与搜索结果树构造纯逻辑（严格遵循 `data-model.md` 的 `DirSearchPreferences.rules`、`DirSearchPreferences.showHidden`、`DirSearchPreferences.respectGitignore`）
- [ ] T011 [US2] 在 `src/rows.ts`、`src/sidebar-file-tools/file-ops.ts`、`src/sidebar-file-tools/index.ts` 与 `src/client/sidebar-file-tools/file-ops-api.ts` 新增 `SIDEBAR_FILE_TOOLS_OPS_PATHS.search`、接入 `SidebarFileOpsService.search`（读取 `DirectorySearchRequest.sessionId` 与 `DirectorySearchRequest.path`）、注册 `POST /api/dsh-practical-tools/sidebar-file-tools/ops/search` 路由并导出 `apiSearchDirectory` 客户端函数
- [ ] T012 [US2] 新建 `src/client/sidebar-file-tools/dir-search-bar.tsx` 实现与 DSH 原生对齐的搜索栏组件与浮动搜索设置弹窗（复用 `@deepseek-ai/dsh-client-ui-primitives` 图标与 `Tooltip`，提供 `data-files-search`、`data-files-search-settings-toggle`、`data-files-show-hidden`、`data-files-search-clear`、`data-files-search-settings`、`data-files-respect-gitignore` 等原生语义属性）
- [ ] T013 [US2] 在 `src/client/sidebar-file-tools/dir-browser-tab.tsx` 集成顶栏搜索切换按钮（`data-files-search-toggle`）、`DirSearchBar`、搜索状态行（`StateDot` + 结果数）、`sidebar.files.tree` `highlight` 结果树、空/截断/不完整/失败重试提示、刷新同步重搜、`showHidden` 常规树过滤、方向键与 `Escape` 交互，并扩展模块级缓存保存 `data-model.md` 的 `CachedDirBrowserState.expanded`、`CachedDirBrowserState.levels`、`CachedDirBrowserState.searchBarOpen`、`CachedDirBrowserState.searchQuery`、`CachedDirBrowserState.searchExpanded`、`CachedDirBrowserState.searchResult`
- [ ] T014 [US2] 在 `tests/client-sidebar-file-ops.test.ts` 同步检查并补充目录浏览状态缓存清理验证

**Checkpoint**: US1 与 US2 全部功能与纯逻辑测试就绪，通过 `pnpm format && pnpm check`。

---

## Phase 4: User Story 3 - 原生文件 Tab 与插件文件夹 Tab 均支持 Ctrl+F / Cmd+F 打开搜索 (Priority: P2)

**Goal**: 在 DSH 原生文件 Tab 与插件文件夹 Tab 内统一支持 `Ctrl+F`（macOS `Cmd+F`）展开并聚焦当前 Tab 搜索框（选中已有搜索词），支持多分栏隔离，在编辑器、终端、对话区、弹窗与其他输入框中放行。

**Independent Test**: 纯 Node 单测覆盖跨平台按键匹配与上下文作用域分类；隔离实机验证原生 Tab、插件文件夹 Tab、路径栏输入态、分栏双 Tab 与编辑器/终端/对话区隔离边界。

### Tests for User Story 3

- [ ] T015 [US3] 在 `tests/client-dir-search-and-shortcuts.test.ts` 扩充 `isFileSearchShortcut` 与 `classifyFileSearchShortcutTarget` 边界单测（覆盖 Windows/Linux `Ctrl+F`、macOS `Cmd+F`、大小写与 `KeyF`、组合 `Alt`/`Shift`、IME `isComposing`，以及编辑器、Diff、终端、弹窗、对话输入框、路径栏、搜索框与文件树上下文判定）

### Implementation for User Story 3

- [ ] T016 [US3] 在 `src/client/sidebar-file-tools/file-shortcuts.ts` 导出 `isFileSearchShortcut`、`classifyFileSearchShortcutTarget` 并在 `installFileShortcuts` 捕获阶段接入 `Ctrl+F` / `Cmd+F` 处理：跟踪最近指针交互所属右侧栏面板，精准定位当前可见 `[data-files-page]`，在路径栏输入态先失焦复位，随后展开（若收起）并聚焦选中目标 `input[data-files-search]`

**Checkpoint**: US1、US2、US3 全部完成，通过 `pnpm format && pnpm check`。

---

## Phase 5: Polish, Docs & Verification

**Purpose**: 同步用户与技术文档、执行测试合规审查、通过完整质量门禁并完成四重隔离实机验证。

- [ ] T017 [P] 更新 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md` 与 `docs/development.md` 同步顶栏能力、`/ops/search` 路由、`open-in-app` 依赖、`Ctrl/Cmd+F` 机制与测试清单
- [ ] T018 逐条对照 `.specify/constitution.md` 原则 II、III、V、VI 审查全部新增源码、注释与测试用例（确认无假 DOM、无静态文案/CSS 字面值断言、无本机绝对路径）
- [ ] T019 运行 `pnpm format && pnpm run full-check` 确认类型检查、lint、`test:code`、构建、类型声明与 `test:dist` 全部通过（退出码 0）
- [ ] T020 按 `specs/096-folder-tab-header-sync/quickstart.md` 与 `.dsh/skills/real-device-test/SKILL.md` 执行四重隔离实机测试，验证 US1–US3 全部 `[Real-Device: DSH]` 场景与回归用例（控制台 `console.error` 与 `pageerror` 为 0）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Foundational)**: 无依赖，最先完成。
- **Phase 2 (US1)**: 依赖 Phase 1；构成可独立验证的 MVP（顶栏对齐 + 移除返回工作区 + 外部应用打开）。
- **Phase 3 (US2)**: 依赖 Phase 1 与 Phase 2（共用 `dir-browser-tab.tsx` 顶栏与布局）。
- **Phase 4 (US3)**: 依赖 Phase 3（插件文件夹 Tab 已具备 `data-files-search-toggle` 与 `data-files-search`，与原生 `files` Tab 统一驱动）。
- **Phase 5 (Polish & Verification)**: 依赖 Phase 2–4 全部完成。

### Parallel Opportunities

- Phase 1：`T002`、`T003` 可并行执行。
- Phase 3：`T007` 与 `T008`（测试），`T009` 与 `T010`（前后端纯逻辑核心模块）可并行执行。
- Phase 5：`T017` 文档更新可与注释自检并行准备。
