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

- [ ] T001 [US1] 在隔离实机 DSH 确认未打开 Markdown 标签页时通过 `src/client/sidebar-file-tools/markdown-line-highlight.tsx` 完成宿主渲染态滚顶与 2 秒渐隐高亮（依赖 US2 构建产物就绪后与实机回归合并验证）

---

## Phase 2: User Story 2 - 已打开标签页时点击 Markdown 行引用沿用当前展示格式 (Priority: P1)

**Goal**: 已打开 `.md` / `.markdown` 标签页点击聊天区带行号链接时沿用原有展示格式（宿主渲染态、草稿渲染预览态或源码编辑态），并在对应视图内将目标行滚动至视口顶部高亮。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证 `LineNavigationInput.preservePreview` 状态迁移；在隔离实机 DSH 分别验证干净源码态、未保存源码态、草稿渲染预览态与宿主渲染态下的点击行为。

### Tests for User Story 2

> **NOTE: 先编写纯逻辑单测并确认未实现前失败，再执行实现**

- [ ] T002 [US2] 编写 `LineNavigationInput.preservePreview` 纯逻辑单测（覆盖 `previewDraft: true` + `preservePreview: true` 在 `draftLoaded` 未就绪等待、仅 `draftLoaded: true` 且 `editorReady: false` 时返回 `reveal`、带与不带 `revision` 去重，以及 `preservePreview: false/undefined` 返回 `exit-preview`）in `tests/client-sidebar-line-navigation.test.ts`

### Implementation for User Story 2

- [ ] T003 [US2] 在 `LineNavigationTracker.plan` 实现 `preservePreview` 支持（对齐 `specs/102-markdown-tab-format/data-model.md` 的 `LineNavigationInput.key`、`LineNavigationInput.revision`、`LineNavigationInput.rawLine`、`LineNavigationInput.draftLoaded`、`LineNavigationInput.draftFailed`、`LineNavigationInput.editorReady`、`LineNavigationInput.previewDraft` 与 `LineNavigationInput.preservePreview` 约束）in `src/client/sidebar-file-tools/line-navigation.ts`
- [ ] T004 [US2] 更新 `EditableDocumentBody` 行号导航协调逻辑：移除干净源码态点击 `[data-document-viewer-menu]` 与未保存源码态强制 `setPreviewDraft(true)` 分支，统一传入 `preservePreview: isMarkdownDoc`，在 `isMarkdownDoc && previewDraft` 下保留草稿渲染预览态定位高亮，其余源码态等待编辑器就绪后就地调用 `editor.revealLine` in `src/client/sidebar-file-tools/editable-document.tsx`

**Checkpoint**: `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 全部通过，User Story 2 源码与纯函数测试就绪。

---

## Phase 3: Polish, Docs, Real-Device Verification & Full Gate

**Purpose**: 同步技术文档、审查测试合规、运行全量门禁并完成四重隔离实机验证。

- [ ] T005 [P] 更新「侧栏能力增强」行号导航说明，明确未打开标签页默认渲染态打开、已打开标签页沿用当前格式定位高亮 in `docs/how-it-works.md`
- [ ] T006 按宪章原则 II / IV / V 核查变更文件与单元测试（纯 Node 确定性、无静态文案/CSS 字面值断言、无本机绝对路径），并运行 `pnpm format && pnpm run full-check` 确认退出码为 0
- [ ] T007 按 `specs/102-markdown-tab-format/quickstart.md` 与 `.dsh/skills/real-device-test/SKILL.md` 执行四重隔离实机 DSH 验证（覆盖未打开 `.md` 渲染态打开高亮，以及已打开 `.md` 在干净源码态、未保存源码态、草稿渲染预览态与宿主渲染态各自沿用原格式滚顶高亮、切 Tab 无误闪与控制台 0 报错）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 2 (US2)**: 无前置阻塞，立即开始；T002 先行失败 -> T003 实现 -> T004 依赖 T003。
- **Phase 1 (US1)**: T001 为实机验证任务，随 Phase 3 的 T007 在构建产物就绪后统一执行隔离实机验证。
- **Phase 3 (Polish & Verification)**: T005 可与 T004 后并行；T006 依赖 T002–T005 全部完成；T007 依赖 T006 构建门禁通过。

### MVP Scope

Phase 2（T002–T004）与 Phase 1 行为合集即为完整可交付的最小功能切片。
