---

description: "插件前端按需加载与语言包分包任务清单"
---

# Tasks: 插件前端按需加载与语言包分包

**Input**: Design documents from `specs/060-lazy-load-client/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/client-chunks.md`, `quickstart.md`

**Tests**: 依据项目宪章 II（测试同步），同步新增并更新单元测试、产物契约测试、打包校验与 DSH `0.3.0-rc.2` 实机验证。

**Organization**: 任务按独立用户故事（US1~US4）组织，每个阶段可独立验证并对应一次独立 git commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（操作不同文件且无未完成前置依赖）
- **[Story]**: 对应用户故事（`US1`、`US2`、`US3`、`US4`）

---

## Phase 1: Setup & Chunk Infrastructure

**Purpose**: 建立分包运行时加载器与支持 `client.<name>.js` 分包的 `tsdown` 构建基建

- [X] T001 实现支持 `require.async('./client.<name>.js')` 与单测动态 `import()` 回退的统一分包加载器 in `src/client/chunk-loader.ts`
- [X] T002 重构多客户端分包构建配置与共享依赖别名映射插件（输出 `client.js` 与全部 `client.<name>.js`，自动注入 `chunk` 与 `deps` 声明） in `tsdown.config.ts`

---

## Phase 2: Foundational Shared Facades & Core Singletons

**Purpose**: 拆分跨分包共享的轻量状态桥接与 CodeMirror 6 单例核心，避免状态割裂或双份 CodeMirror 实例

**⚠️ CRITICAL**: 阻塞 US1~US3 全部按需分包拆分

- [X] T003 [P] 创建 `sidebar-file-tools` 共享轻量状态与 API 门面模块（聚合 `draft-store`、`text-quote-jump`、`file-ops-api`、`file-clipboard`、`font-size`、`tab-title-and-close` 与 `locales` 基础引用） in `src/client/sidebar-file-tools/shared-entry.ts`
- [X] T004 [P] 创建 CodeMirror 6 单例核心导出模块（统一导出 `@codemirror/state`、`@codemirror/view`、`@codemirror/language`、`@codemirror/commands`、`@codemirror/search`、`@codemirror/autocomplete`、`@lezer/common`、`@lezer/highlight`、`@lezer/lr`） in `src/client/sidebar-file-tools/cm-core.ts`

**Checkpoint**: 共享状态桥与 CM 核心单例就绪，可推进各用户故事

---

## Phase 3: User Story 1 - 首屏轻量化与功能块/配置面板按需加载 (Priority: P1) 🎯 MVP

**Goal**: 首屏 `dist/client.js` 仅保留字典注册与状态轮询，五大功能块、配置面板、外部目录浏览器与草稿富预览全部拆为按需分包。

**Independent Test**: 验证 `dist/client.js` 体积大幅下降且不含任何功能重实现与 CodeMirror 符号；禁用的行不触发对应分包请求；配置面板与目录/草稿预览仅在打开时请求。

### Implementation for User Story 1

- [X] T005 [US1] 改造状态轮询按需调度逻辑，使用 `loadClientChunk` 动态拉取已启用的五大功能分包并安全处理加载中卸载竞态 in `src/client/status.ts`
- [X] T006 [P] [US1] 拆分官方功能配置轻壳层与重型表单面板（`official-features.tsx` 仅注册槽位并按需加载 `official-config-panel.tsx`） in `src/client/official-features.tsx` and `src/client/official-config-panel.tsx`
- [X] T007 [P] [US1] 改造 `sidebar-file-tools` 入口与子路由引用共享桥接，并将字号配置面板、外部目录浏览器与草稿富预览改为 `loadClientChunk` 按需加载 in `src/client/sidebar-file-tools/index.tsx`, `src/client/sidebar-file-tools/editable-document.tsx`, and `src/client/sidebar-file-tools/path-bar-edit.tsx`
- [X] T008 [US1] 更新状态轮询与功能模块按需挂载、取消竞态及禁用隔离单元测试 in `tests/client-status.test.ts` and `tests/client-bundle.test.ts`

**Checkpoint**: US1 完成，首屏仅加载轻量入口与已启用功能块

---

## Phase 4: User Story 2 - 编辑器内核与 Diff 视图按需加载 (Priority: P1)

**Goal**: 将代码编辑引擎与冲突 Diff 视图拆出至 `client.editor.js`，仅在打开可编辑文件、进入编辑态或打开 Diff Tab 时按需加载并复用缓存。

**Independent Test**: 浏览工作区与文件列表不触发 `client.editor.js` 与 `client.cm-core.js`；打开可编辑文件或 Diff 时触发加载且所有编辑、保存、查找与 Diff 行替换功能完整可用。

### Implementation for User Story 2

- [X] T009 [P] [US2] 创建编辑器与 Diff 视图按需分包入口（导出 `EditableCodeEditor`、`ConflictDiffBody` 与相关辅助接口） in `src/client/sidebar-file-tools/editor-entry.ts`
- [X] T010 [US2] 改造 `EditableDocumentBody` 为异步按需加载 `client.editor.js` 并安全处理组件卸载竞态与加载中占位状态 in `src/client/sidebar-file-tools/editable-document.tsx`
- [X] T011 [US2] 改造冲突 Diff 视图 `ConflictDiffBody` 为异步按需加载 `client.editor.js`，保持右侧同步与行替换撤销一致 in `src/client/sidebar-file-tools/conflict-tabs.tsx`
- [X] T012 [US2] 补充编辑器与 Diff 分包按需加载、并发复用与卸载竞态保护单元测试 in `tests/client-sidebar-file-tools.test.ts`

**Checkpoint**: US2 完成，不打开文件或 Diff 时零加载编辑内核

---

## Phase 5: User Story 3 - 语言包按需拆分、纯文本先行渲染与热注入 (Priority: P2)

**Goal**: 将 10 个 CodeMirror 语言包拆为独立 `client.lang-*.js` 分包；打开代码文件时先渲染纯文本编辑器立即可交互，随后按需拉取对应语言包热注入高亮，加载失败时降级保持纯文本可用。

**Independent Test**: 打开 `.ts` 仅加载 `client.lang-javascript.js`；打开 `.vue` 自动补齐 HTML/JS/CSS 与 Vue 语言包；纯文本无请求；加载失败不影响编辑、保存与行定位。

### Implementation for User Story 3

- [X] T013 [P] [US3] 创建 10 个独立语言包分包入口（`css`、`html`、`javascript`、`json`、`markdown`、`python`、`sql`、`vue`、`xml`、`yaml`），其中复合语言按声明复用基础语言分包 in `src/client/sidebar-file-tools/lang/*.ts`
- [X] T014 [US3] 实现语言后缀解析、分包按需加载器（并发去重、成功缓存、失败可重试）与纯扩展导出 in `src/client/sidebar-file-tools/language-loader.ts`
- [X] T015 [US3] 改造 `EditableCodeEditor` 为初始纯文本 `Compartment` 挂载并在对应语言包就绪后热注入高亮（含实例销毁与路径切换代次防竞态） in `src/client/sidebar-file-tools/editor-engine.ts`
- [X] T016 [US3] 更新并新增异步语言热注入、复合语言依赖、并发去重与失败降级单元测试 in `tests/client-editor-comment.test.ts` and `tests/client-language-loader.test.ts`

**Checkpoint**: US3 完成，各语言按需加载且编辑体验零阻塞

---

## Phase 6: User Story 4 - 首次选中「文件」树 DOM 监听与样式重算优化 (Priority: P2)

**Goal**: 优化文件树首次渲染与目录展开时的 DOM 监听与批量注入开销，消除首次选中「文件」阶段的主线程 LongTask 与冗余样式重算。

**Independent Test**: 单测验证变更记录过滤、局部子树扫描与会话能力批量缓存；实机验证首次选中「文件」主线程耗时与 LongTask 显著下降。

### Implementation for User Story 4

- [X] T017 [P] [US4] 优化悬停 `@` 按钮增强：在真实 `MutationObserver` 中过滤非文件条目及自身按钮变更、扫描新增子树并按批次缓存 `canInsertMention` 结果 in `src/client/sidebar-file-tools/hover-mention.ts`
- [X] T018 [P] [US4] 优化隐藏项与编辑器菜单观察器：过滤无关 DOM 变更记录并忽略本插件自身注入属性，消除自激重扫 in `src/client/sidebar-file-tools/hidden-files.ts` and `src/client/sidebar-file-tools/editable-document.tsx`
- [X] T019 [US4] 更新并补充 `MutationRecord` 过滤与批量扫描行为单元测试 in `tests/client-sidebar-hover-mention.test.ts`

**Checkpoint**: US4 完成，文件树首次渲染长任务与冗余样式重算消除

---

## Phase 7: Polish, Docs, Packaging & Real-Device Verification

**Purpose**: 完善产物契约与打包校验测试，更新技术文档，在 DSH `0.3.0-rc.2` 实机复测全量功能与性能并保留现场

- [X] T020 [P] 更新产物与打包测试，校验所有 `dist/client.*.js` 进包、首屏 `dist/client.js` 体积与不含 CodeMirror/重模块符号以及各分包 `window.__ModuleLoader__.load` 契约 in `tests/package-pack.test.ts` and `tests/client-bundle.test.ts`
- [X] T021 [P] 更新包结构与构建产物说明文档，记录分级按需分包布局与语言包热注入机制 in `docs/how-it-works.md` and `docs/development.md`
- [X] T022 运行完整静态与产物门禁 `pnpm format && pnpm check && pnpm build`
- [X] T023 在 DSH `0.3.0-rc.2` 实机测试环境中对 `rdt-bench-with-plugin` 执行全量功能回归（`browser-test.mjs` + 按需分包网络验证），并与 `rdt-bench-no-plugin` 复测首屏、首次打开侧边栏、首次选中「文件」及首次打开代码文件性能对比（保留两个对比 profile 现场，退出测试进程）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)** → **Phase 2 (Foundational)** → **Phase 3~6 (US1~US4)** → **Phase 7 (Polish & Real-Device)**
- 其中 **US1 (Phase 3)** 与 **US2 (Phase 4)** 属于 P1 核心分包链路（建议顺序执行以确保 `editable-document.tsx` 修改不冲突）；**US3 (Phase 5)** 依赖 `cm-core.ts` 与 `editor-engine.ts`；**US4 (Phase 6)** 与 US2/US3 文件正交，可紧随 US1/US2 后执行。

### Parallel Opportunities

- Phase 2: `T003` (`shared-entry.ts`) 与 `T004` (`cm-core.ts`) 可并行
- Phase 3 (US1): `T006` (`official-features` 拆分) 与 `T007` (`sidebar-file-tools` 入口/面板拆分) 可并行
- Phase 5 (US3): `T013`（10 个语言入口文件）可与前置测试准备并行
- Phase 6 (US4): `T017` (`hover-mention.ts`) 与 `T018` (`hidden-files.ts`) 可并行
- Phase 7: `T020`（测试更新）与 `T021`（文档更新）可并行

### Implementation Strategy

- **MVP**: 完成 Phase 1~3 即可交付首屏轻量化与五大功能块/配置面板按需加载；随后依次落地编辑器引擎按需加载（Phase 4）、10 个语言包按需热注入（Phase 5）与文件树 DOM 监听优化（Phase 6），最终通过全量门禁与 DSH `0.3.0-rc.2` 实机对比回归（Phase 7）。

---

## Phase 8: Convergence

- [X] T024 补全 `shared-entry.ts` 对 `SFT_SHARED_ALIASES` 全部模块的完整导出（消除 `resolveAbsoluteQuotePath`、`resolveMarkdownSourceRange`、`extractUploadFilesFromDataTransfer` 等缺失），并在 `tests/client-bundle.test.ts` 增加构建产物导出完整性校验 per FR-005 / SC-005 / I-001 / I-002 (partial)
- [X] T025 修复 `file-shortcuts.ts` 在未打开或未点击文件夹时直接按 `Ctrl+V` 粘贴到可见文件树根或当前会话工作区根路径 `cwd` 的回退逻辑，并补充单元测试 per FR-005 / SC-005 / I-002 (partial)
- [X] T026 运行 `pnpm format && pnpm check && pnpm build` 并在 DSH `0.3.0-rc.2` 实机复测选中正文「引用文本」浮窗与无选定目录直接 `Ctrl+V` 粘贴到工作区根路径，确认零控制台报错 per SC-005 / I-001 / I-002 (partial)
