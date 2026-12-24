---
description: "Task list for preserving existing Markdown tab format on line navigation"
---

# Tasks: Markdown 行引用保留已打开标签页格式

**Input**: Design documents from `/specs/102-markdown-tab-format/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事优先级分阶段组织，便于独立实施、验证与按阶段提交。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（涉及不同文件、无前置阻塞依赖）
- **[Story]**: 所属用户故事（`US1`、`US2`）
- 每条任务均注明精确仓库相对路径

---

## Phase 1: User Story 1 - 未打开标签页时点击 Markdown 行引用在渲染页打开并高亮 (Priority: P1) 🎯 MVP

**Goal**: 确认未打开 `.md` / `.markdown` 标签页时点击聊天区带行号链接由宿主 `TextPreview` 默认以 `MARKDOWN_BODY_ID` 渲染态打开，并由 `MarkdownLineHighlighter` 滚顶与 2 秒高亮。

**Independent Test**: 在隔离实机 DSH 中关闭 `guide.md` 标签页后点击 `[guide.md:60](path#L60)`，验证打开宿主 Markdown 渲染态并滚顶高亮目标行。

### Verification for User Story 1

- [X] T001 [US1] 在隔离实机 DSH 确认未打开 Markdown 标签页时通过 `src/client/sidebar-file-tools/markdown-line-highlight.tsx` 完成宿主渲染态滚顶与 2 秒渐隐高亮（依赖 US2 构建产物就绪后与实机回归合并验证）

---

## Phase 2: User Story 2 - 已打开标签页时点击 Markdown 行引用沿用当前展示格式 (Priority: P1)

**Goal**: 已打开 `.md` / `.markdown` 标签页点击聊天区带行号链接时沿用原有展示格式（宿主渲染态、草稿渲染预览态或源码编辑态），并在对应视图内将目标行滚动至视口顶部高亮。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证 `LineNavigationInput.preservePreview` 状态迁移；在隔离实机 DSH 分别验证干净源码态、未保存源码态、草稿渲染预览态与宿主渲染态下的点击行为。

### Tests for User Story 2

> **NOTE: 先编写纯逻辑单测并确认未实现前失败，再执行实现**

- [X] T002 [US2] 编写 `LineNavigationInput.preservePreview` 纯逻辑单测（覆盖 `previewDraft: true` + `preservePreview: true` 在 `draftLoaded` 未就绪等待、仅 `draftLoaded: true` 且 `editorReady: false` 时返回 `reveal`、带与不带 `revision` 去重，以及 `preservePreview: false/undefined` 返回 `exit-preview`）in `tests/client-sidebar-line-navigation.test.ts`

### Implementation for User Story 2

- [X] T003 [US2] 在 `LineNavigationTracker.plan` 实现 `preservePreview` 支持（对齐 `specs/102-markdown-tab-format/data-model.md` 的 `LineNavigationInput.key`、`LineNavigationInput.revision`、`LineNavigationInput.rawLine`、`LineNavigationInput.draftLoaded`、`LineNavigationInput.draftFailed`、`LineNavigationInput.editorReady`、`LineNavigationInput.previewDraft` 与 `LineNavigationInput.preservePreview` 约束）in `src/client/sidebar-file-tools/line-navigation.ts`
- [X] T004 [US2] 更新 `EditableDocumentBody` 行号导航协调逻辑：移除干净源码态点击 `[data-document-viewer-menu]` 与未保存源码态强制 `setPreviewDraft(true)` 分支，统一传入 `preservePreview: isMarkdownDoc`，在 `isMarkdownDoc && previewDraft` 下保留草稿渲染预览态定位高亮，其余源码态等待编辑器就绪后就地调用 `editor.revealLine` in `src/client/sidebar-file-tools/editable-document.tsx`

**Checkpoint**: `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 全部通过，User Story 2 源码与纯函数测试就绪。

---

## Phase 3: User Story 3 - 插件文件夹 Tab `.` 开头条目与宿主保持一致原色 (Issue I-001, Priority: P2)

**Goal**: 移除插件自定义文件夹 Tab 向宿主 `sidebar.files.tree` 工厂传递的 `meta.hidden`，使 `.` 开头文件与文件夹在浏览态与搜索态均以原色展示并对齐宿主 `files` Tab。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-dir-search-and-shortcuts.test.ts` 验证浏览树与搜索树映射省略 `meta.hidden`；隔离实机对比宿主 `files` Tab 与插件 `dsh-sft-dir-browser` Tab 中 `.` 开头文件与文件夹计算文字颜色一致。

### Tests for User Story 3

> **NOTE: 先编写/更新纯逻辑单测并确认未修改前失败，再执行实现**

- [X] T005 [US3] 更新 `buildDirSearchTree` 单测并新增 `buildDirBrowseTreeState` 纯函数单测（验证 `.env`/`.claude` 等以 `.` 开头的文件与目录映射 `meta` 仅包含 `kind` 且 `showHidden: false` 过滤与 `omitted: 'hidden'` 保持完整）in `tests/client-dir-search-and-shortcuts.test.ts`

### Implementation for User Story 3

- [X] T006 [US3] 在 `buildDirSearchTree` 与 `DirSearchTreeModel` 移除 `meta.hidden`，仅向树条目传递 `meta: { kind }` in `src/client/sidebar-file-tools/dir-search-model.ts`
- [X] T007 [US3] 提取纯函数 `buildDirBrowseTreeState` 并移除 `NativeTreeEntry.meta.hidden` 传递，仅传递 `meta: { kind: item.type }` 并保留 `showHidden` 过滤与 `omitted: 'hidden'` 逻辑 in `src/client/sidebar-file-tools/dir-browser-tab.tsx`

**Checkpoint**: `pnpm test:code tests/client-dir-search-and-shortcuts.test.ts` 全部通过，User Story 3 源码与纯函数测试就绪。

---

## Phase 4: Polish, Docs, Real-Device Verification & Full Gate

**Purpose**: 同步技术文档、审查测试合规、运行全量门禁并完成四重隔离实机验证。

- [X] T008 [P] 更新「侧栏能力增强」行号导航与文件夹 Tab 树条目原色对齐宿主的说明 in `docs/how-it-works.md`
- [X] T009 按宪章原则 II / IV / V 核查变更文件与单元测试（纯 Node 确定性、无静态文案/CSS 字面值断言、无本机绝对路径），并运行 `pnpm format && pnpm run full-check` 确认退出码为 0
- [X] T010 按 `specs/102-markdown-tab-format/quickstart.md` 与 `.dsh/skills/real-device-test/SKILL.md` 执行四重隔离实机 DSH 验证（覆盖未打开 `.md` 渲染态打开高亮、已打开 `.md` 四种形态沿用原格式滚顶高亮、切 Tab 无误闪、插件文件夹 Tab 与宿主 `files` Tab `.` 开头条目颜色一致，以及控制台 0 报错）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 2 (US2)**: 已完成（`T002`–`T004`）。
- **Phase 3 (US3 / I-001)**: 无前置阻塞，立即开始；T005 先行失败 -> T006 / T007 实现。
- **Phase 1 (US1)**: T001 为实机验证任务，随 Phase 4 的 T010 在构建产物就绪后统一执行隔离实机验证。
- **Phase 4 (Polish & Verification)**: T008 可在 T007 后并行；T009 依赖 T002–T008 全部完成；T010 依赖 T009 构建门禁通过。

### MVP Scope

Phase 2（T002–T004）与 Phase 1 行为合集为 Markdown 行引用主切片，Phase 3（T005–T007）为并发收口补充的文件夹条目原色对齐需求。
