# Tasks: 修复多会话与重开标签页首次点击行号引用未滚动高亮

**Input**: Design documents from `/specs/105-md-initial-line-highlight/`

**Prerequisites**: plan.md (required), spec.md (required), research.md, quickstart.md

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Include exact file paths in descriptions

---

## Phase 1: User Story 1 - 跨会话首次点击 Markdown 行号链接立即滚动并高亮 (Priority: P1) 🎯 MVP

**Goal**: 让 `resolveNavigationKey` 组合非空 `tabId` 与 `resourceAddress`，彻底消除不同会话同序号 `tabId` 碰撞及同文件副本标签页碰撞。

**Independent Test**: 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证跨会话同 `tabId` 隔离与同文件多副本标签页隔离。

### Tests for User Story 1

- [X] T001 [US1] 更新并补充 `resolveNavigationKey` 复合键与跨会话同 `tabId` 隔离、同文件副本标签页隔离及空值/空白回退单测 in `tests/client-sidebar-line-navigation.test.ts`

### Implementation for User Story 1

- [X] T002 [US1] 更新 `resolveNavigationKey(tabId, resourceAddress)` 返回 `tab:<tabId>::<resourceAddress>` 复合键并保留任一为空时的回退语义 in `src/client/sidebar-file-tools/line-navigation.ts`

**Checkpoint**: 跨会话同 `tabId` 与多副本标签页的导航键完全隔离，US1 单测全通。

---

## Phase 2: User Story 2 - 跨会话代码文件与关闭恢复标签页的首次行号定位准确触发 (Priority: P1)

**Goal**: 在 `LineNavigationTracker` 新增 `bindSignal(key, signal)`，并在 `MarkdownLineHighlighter` 与 `EditableDocumentBody` 接入 `tab.signal` 生命周期清理，确保关闭重开与撤销恢复后首次行号导航准确触发且无内存泄漏。

**Independent Test**: 运行 `pnpm test:code tests/client-sidebar-line-navigation.test.ts` 验证 `bindSignal` 中止清理、已中止信号、幂等重复绑定、换绑新信号与 `clear`/`reset` 解除监听。

### Tests for User Story 2

- [X] T003 [US2] 补充 `LineNavigationTracker.bindSignal` 正常与边界单测（中止清理、已中止输入、重复绑定幂等、换绑新信号清空旧状态、`clear`/`reset` 解绑防误删）in `tests/client-sidebar-line-navigation.test.ts`

### Implementation for User Story 2

- [X] T004 [US2] 在 `LineNavigationTracker` 实现 `bindSignal(key, signal)` 并在 `clear` 与 `reset` 中同步释放已注册监听 in `src/client/sidebar-file-tools/line-navigation.ts`
- [X] T005 [P] [US2] 在 `MarkdownActionSlotProps` 声明可选 `tab.signal` 并在 `MarkdownLineHighlighter` 的导航 `useEffect` 中调用 `lineNavigationTracker.bindSignal(navKey, tabSignal)` in `src/client/sidebar-file-tools/markdown-line-highlight.tsx`
- [X] T006 [P] [US2] 在 `DocumentBodySlotProps` 声明可选 `tab.signal` 并在 `EditableDocumentBody` 的导航 `useEffect` 中调用 `lineNavigationTracker.bindSignal(navKey, tabSignal)` in `src/client/sidebar-file-tools/editable-document.tsx`

**Checkpoint**: `MarkdownLineHighlighter` 与 `EditableDocumentBody` 均具备跨会话隔离与 `tab.signal` 生命周期清理，US1 与 US2 单测全通。

---

## Phase 3: User Story 3 - Markdown 渲染正文延迟挂载时的可靠重试与提交 (Priority: P2)

**Goal**: 确保 `MarkdownLineHighlighter` 与草稿渲染预览在渲染正文 `[data-document-markdown]` 尚未就绪时于有限动画帧内重试，并仅在 `revealMarkdownRenderedLine` 返回成功后提交 `revision`（空文档 `eof` 直接结算）。

**Independent Test**: 在隔离实机 DSH 验证首次打开未缓存多节 Markdown 文件、空 Markdown 文件及重复点击同一行号链接的表现。

### Implementation for User Story 3

- [X] T007 [P] [US3] 加固 `MarkdownLineHighlighter` 的 `reveal` 分支：空文档直接结算、双帧后在有限帧窗口内等待 `[data-document-markdown]` 挂载并仅在 `revealMarkdownRenderedLine` 返回 `true` 时提交 `revision` in `src/client/sidebar-file-tools/markdown-line-highlight.tsx`
- [X] T008 [P] [US3] 加固 `EditableDocumentBody` 的 `tryRevealDraft` 分支：仅在 `revealMarkdownRenderedLine` 返回 `true` 时提交 `revision`，否则在剩余帧数内继续重试 in `src/client/sidebar-file-tools/editable-document.tsx`

**Checkpoint**: Markdown 宿主渲染态与草稿渲染预览态在首次挂载时序抖动下均不提前吞掉导航。

---

## Phase 4: Polish, Documentation & Real-Device Verification

**Purpose**: 同步机制文档、审查测试合规性、运行全量质量门禁并执行四重隔离实机测试。

- [X] T009 更新侧栏能力增强行号导航复合键隔离与 `tab.signal` 生命周期清理机制说明 in `docs/how-it-works.md`
- [X] T010 对照 `.specify/constitution.md` 原则 II 与原则 V 审查变更与测试合规性，并运行 `pnpm format && pnpm run full-check` 确认退出码为 0
- [X] T011 按 `specs/105-md-initial-line-highlight/quickstart.md` 在四重隔离实机 DSH `0.4.0-alpha.1` 执行 `run-test.mjs`、`browser-test.mjs` 与跨会话首次 Markdown/代码行号点击、关闭重开、切 Tab 重挂专项验证（保留运行中 GUI 供用户实测）

---

## Phase 5: User Story 4 - Windows 顶部路径栏分隔符一致性（Issue I-001） (Priority: P2)

**Goal**: 在 `path-bar-edit.tsx` 归一化 Windows 盘符与 UNC 路径展示分隔符为 ``，消除文件预览打开期间顶部路径栏先 `/` 后 `` 的跳变。

**Independent Test**: 运行 `pnpm test:code tests/client-path-bar-edit.test.ts` 验证 `normalizePathBarDisplayPath` 正常与边界输入输出；在运行中的隔离实机 GUI 中观测新开预览 Tab 全过程路径栏值无 `/` 跳变。

### Tests for User Story 4

- [ ] T012 [US4] 在 `tests/client-path-bar-edit.test.ts` 新增 `normalizePathBarDisplayPath` 单元测试，覆盖 Windows 盘符路径、混合分隔符、盘符根目录、UNC 路径、POSIX 路径、相对路径与空值边界

### Implementation for User Story 4

- [ ] T013 [US4] 在 `src/client/sidebar-file-tools/path-bar-edit.tsx` 实现 `normalizePathBarDisplayPath` 并在 `resolvePathBarLabelText` 中调用
- [ ] T014 [US4] 更新 `docs/how-it-works.md` 中的路径栏展示归一化说明并标记 `specs/105-md-initial-line-highlight/issues.md` 中 `I-001` 为 `Resolved`
- [ ] T015 [US4] 运行 `pnpm format && pnpm run full-check` 确认退出码为 0，并在运行中的隔离实机 DSH GUI（HMR 热更新后）验证打开新文件预览标签页期间顶部 `[data-dsh-sft-path-input]` 始终保持反斜杠无跳变

---

## Dependencies & Execution Order

- **Phase 1 (US1)**: 无前置依赖，完成后即解决核心跨会话 `tabId` 碰撞（MVP）。
- **Phase 2 (US2)**: 依赖 Phase 1 完成 `resolveNavigationKey`；`T005` 与 `T006` 修改不同文件可并行。
- **Phase 3 (US3)**: 依赖 Phase 2 完成 `markdown-line-highlight.tsx` 与 `editable-document.tsx` 的信号接入；`T007` 与 `T008` 修改不同文件可并行。
- **Phase 4 (Polish)**: 依赖 Phase 1–3 全部完成；`T011` 依赖 `T010` 构建最新 `dist/`。
