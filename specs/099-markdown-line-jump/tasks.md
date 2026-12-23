---
description: "Task list for Markdown file line jump highlight fix and prompt label format"
---

# Tasks: Markdown 文件行号跳转高亮修复与提示词标签标识

**Input**: Design documents from `/specs/099-markdown-line-jump/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事优先级分阶段组织，便于独立实施、验证与按阶段提交。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（涉及不同文件、无前置阻塞依赖）
- **[Story]**: 所属用户故事（`US1`、`US2`）
- 每条任务均注明精确仓库相对路径

---

## Phase 1: User Story 1 - 点击对话区 Markdown 文件行号链接精准定位并高亮 (Priority: P1) 🎯 MVP

**Goal**: 在「侧栏能力增强」可编辑代码视图中恢复与宿主一致的行号跳转滚动与 2 秒主题色渐隐高亮，覆盖首次异步加载、同行重复点击、草稿预览态退回与切 Tab 防误闪。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证行导航纯函数与状态机边界；随后在隔离实机 DSH 验证前端真实点击、滚动与高亮淡出。

### Tests for User Story 1

> **NOTE: 先编写纯逻辑单测并确认未实现前失败，再执行实现**

- [X] T001 [US1] 编写行导航纯函数与状态机边界单测（覆盖 `normalizeNavigationLine`、`clampLineNumber`、`resolveNavigationKey`、`LineNavigationTracker` 未加载等待、加载就绪定位、重复 `revision` 跳过、递增 `revision` 同行重触发、非法行号结算、加载失败结算、退出草稿预览态与无 `revision` 降级）in `tests/client-sidebar-line-navigation.test.ts`

### Implementation for User Story 1

- [X] T002 [US1] 实现行导航协调纯逻辑模块（对齐 `specs/099-markdown-line-jump/data-model.md` 的 `LineNavigationInput.key`、`LineNavigationInput.revision`、`LineNavigationInput.rawLine`、`LineNavigationInput.draftLoaded`、`LineNavigationInput.draftFailed`、`LineNavigationInput.editorReady`、`LineNavigationInput.previewDraft`、`LineNavigationAction.kind` 与 `LineNavigationTracker.handled` / `LineNavigationTracker.fallbackLine` 状态迁移）in `src/client/sidebar-file-tools/line-navigation.ts`
- [X] T003 [P] [US1] 增强 `EditableCodeEditor.revealLine` 与 `lineMark` 装饰：保留 `data-textpreview-mark="<line>"` 并通过 `data-dsh-sft-mark-phase`（`a`/`b`）交替切换实现 2 秒内重复点击同行号时重启渐隐动画，并复用 `clampLineNumber` in `src/client/sidebar-file-tools/editor-engine.ts`
- [X] T004 [US1] 更新 `EditableDocumentBody` 与 `EDITOR_STYLE_CSS`：补齐 `.dsh-sft-cm-host [data-textpreview-mark]` 基于 `--dsw-alias-interactive-bg-hover-accent` 的 2 秒双关键帧渐隐高亮样式，扩展 `DocumentBodySlotProps` 读取 `tab.id` 与 `tab.navigation.revision`，接入 `lineNavigationTracker` 等待正文就绪并同步文档后执行 `revealLine` 及按需退出 `previewDraft` in `src/client/sidebar-file-tools/editable-document.tsx`
- [X] T005 [US1] 在侧栏增强清理钩子中调用 `lineNavigationTracker.reset()` 避免插件停用重装残留旧导航版本号 in `src/client/sidebar-file-tools/index.tsx`

**Checkpoint**: `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 全部通过，User Story 1 代码实现完整可测。

---

## Phase 2: User Story 2 - 简洁模式文件引用提示词示例包含行号标签标识 (Priority: P2)

**Goal**: 保持 `codex:communication` 文件引用使用 GitHub `#L<n>` / `#L<n>-L<m>` 链接目标格式，在示例标签中明确展示 `:行号` / `:起始行-结束行` 行号标识。

**Independent Test**: 运行 `pnpm test:code tests/codex-behavior.test.ts` 验证五段注册名、段序、非空、无模板占位与总词数预算均通过。

### Implementation for User Story 2

- [X] T006 [US2] 更新 `COMMUNICATION` 文件引用规则与单行/多行/Windows 示例标签为 `[file.ts:10](/abs/path#L10)`、`[file.ts:10-20](/abs/path#L10-L20)`、`[file.ts:10](C:/path#L10)`，同时保持 GitHub `#L` 片段格式与词数预算 in `src/codex-behavior/prompts.ts`
- [X] T007 [US2] 运行 `pnpm test:code tests/codex-behavior.test.ts` 回归验证 `codex-behavior` 五段注册与总词数预算 in `tests/codex-behavior.test.ts`

**Checkpoint**: User Story 1 与 User Story 2 全部通过源码单测。

---

## Phase 3: Polish, Docs, Real-Device Verification & Full Gate

**Purpose**: 同步技术文档、完成隔离实机验证、核查宪章测试合规并通过全量构建与检查门禁。

- [X] T008 [P] 更新 `codex:communication` 规则说明与「侧栏能力增强」行号跳转高亮机制说明 in `docs/how-it-works.md`
- [X] T009 [P] 在测试文件地图中登记 `tests/client-sidebar-line-navigation.test.ts` in `docs/development.md`
- [X] T010 按 `specs/099-markdown-line-jump/quickstart.md` 与 `.dsh/skills/real-device-test/SKILL.md` 执行隔离实机 DSH 验证（首次打开跳转高亮、2 秒淡出、同行重复点击相位切换与切 Tab 防误闪）
- [X] T011 按宪章原则 II / IV / V 核查新增与变更文件（无 CSS/提示词原文断言、无本机绝对路径），并运行 `pnpm format && pnpm run full-check` 确认退出码为 0

---

## Phase 4: Issue I-001 - Markdown 渲染态行号定位高亮与顶部滚动对齐 (Priority: P1)

**Goal**: 响应 `specs/099-markdown-line-jump/issues.md` 的 `I-001`：代码视图与 Markdown 渲染态行定位统一滚动至视口顶部；点击 `.md`/`.markdown` 带行号链接时保持或切回渲染态并精准定位高亮目标渲染元素。

**Independent Test**: 纯 Node 运行 `pnpm test:code tests/client-sidebar-markdown-line-map.test.ts` 验证 Markdown 源码行号映射全语法与边界；在四重隔离实机 DSH 验证代码与 Markdown 渲染态滚顶、高亮、源码态自动切回渲染态与切 Tab 防误闪。

### Tests for Issue I-001

> **NOTE: 先编写纯逻辑单测并确认未实现前失败，再执行实现**

- [ ] T012 [US2] 编写 Markdown 源码行号到结构块路径映射纯函数单测（覆盖 `isMarkdownFilePath`、`indexMarkdownBlocks` 与 `resolveMarkdownLineTarget`：frontmatter、标题、段落、多级嵌套列表、任务列表、GFM 表格、围栏代码块及块内行、引用块、分割线、引用定义忽略、空行回落、越界钳制与空文档）in `tests/client-sidebar-markdown-line-map.test.ts`

### Implementation for Issue I-001

- [ ] T013 [US2] 实现零依赖 Markdown 源码行号结构映射纯函数模块（对齐 `specs/099-markdown-line-jump/data-model.md` 的 `MarkdownBlockNode.kind`、`MarkdownBlockNode.startLine`、`MarkdownBlockNode.endLine`、`MarkdownBlockNode.items`、`MarkdownBlockNode.rows`、`MarkdownBlockNode.codeContentStartLine`、`MarkdownBlockNode.codeLineCount`、`MarkdownBlockNode.children`、`MarkdownLineTarget.kind`、`MarkdownLineTarget.steps` 与 `MarkdownLineTarget.resolvedLine`）in `src/client/sidebar-file-tools/markdown-line-map.ts`
- [ ] T014 [P] [US1] 将 `EditableCodeEditor.revealLine` 的滚动对齐参数由 `{ y: 'center' }` 改为 `{ y: 'start' }`（滚动至视口顶部对齐宿主原版）in `src/client/sidebar-file-tools/editor-engine.ts`
- [ ] T015 [US2] 实现宿主 Markdown 渲染态行定位控制器 `MarkdownLineHighlighter` 与渲染 DOM 定位滚动高亮工具（消费 `sidebar.right.tab.document.action` 的 `content` 与 `useTabInfo`、支持超长文件滚动分页加载、将目标元素滚动至 `[data-textpreview-body]` 顶部并写入 `data-dsh-sft-md-mark` 与交替 `data-dsh-sft-mark-phase`、复用 `lineNavigationTracker` 防切 Tab 误闪）in `src/client/sidebar-file-tools/markdown-line-highlight.tsx`
- [ ] T016 [US2] 更新 `EditableDocumentBody` 与 `EDITOR_STYLE_CSS`：补齐 `[data-document-markdown] [data-dsh-sft-md-mark]`（含表格行单元格）2 秒双关键帧渐隐高亮样式；对 `.md`/`.markdown` 在源码编辑态收到带有效行号的新 `revision` 时自动切回渲染态（干净态经顶栏切至宿主渲染视图，未保存态切至 `previewDraft` 并在草稿渲染容器中定位滚顶高亮）in `src/client/sidebar-file-tools/editable-document.tsx`
- [ ] T017 [US2] 在 `sidebar.right.tab.document.action` 槽位为宿主 `MARKDOWN_BODY_ID` 注册 `MarkdownLineHighlighter` in `src/client/sidebar-file-tools/index.tsx`
- [ ] T018 [P] 同步更新 `docs/how-it-works.md`、`docs/development.md` 与 `docs/known-risks.md` 关于 Markdown 渲染态行定位高亮与顶部滚动的说明
- [ ] T019 运行四重隔离实机 DSH 验证（覆盖代码与 Markdown 渲染态首次滚顶高亮、从源码态自动切回渲染态、同行重复点击相位切换与切 Tab 防误闪）、运行 `pnpm format && pnpm run full-check` 退出码 0、将 `specs/099-markdown-line-jump/issues.md` 中 `I-001` 置为 `Resolved`，并保持隔离实机 GUI 运行供用户验收

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (US1 - P1 MVP)**: 无前置阻塞，可立即执行；T001 先行失败 -> T002 实现 -> T003 可与 T002 并行 -> T004 依赖 T002、T003 -> T005 依赖 T002。
- **Phase 2 (US2 - P2)**: 与 Phase 1 相互独立，可在 Phase 1 完成后或并行推进。
- **Phase 3 (Polish & Verification)**: 依赖 Phase 1 与 Phase 2 全部完成；T008 与 T009 可并行，T010（隔离实机验证）在构建产物就绪后执行，T011 作为最终收口门禁执行。

### MVP Scope

Phase 1（T001–T005）即为可独立交付并验证的最小可行修复（MVP）。
