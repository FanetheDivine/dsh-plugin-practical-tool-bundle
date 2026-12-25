---
description: "Task list for updating Background jobs system prompt to avoid indefinite waits without notification"
---

# Tasks: 规避后台任务卡住导致会话无限等待

**Input**: Design documents from `/specs/110-job-hang-timeout/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `quickstart.md`

**Organization**: Tasks are grouped by user story so each story is independently implementable and testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2)
- Every task includes an exact file path

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Ensure worktree dependencies are ready for Vitest and `full-check`.

- [X] T001 Install or verify workspace dependencies in `package.json` (`pnpm install` if `node_modules` is absent in worktree)

---

## Phase 2: User Story 1 - 重构 Background jobs 规则顺序并增加防卡死引导 (Priority: P1) 🎯 MVP

**Goal**: 将 `JOB_WAIT_RULE` 更新为用户确认的六条规则顺序与防卡死检查约束，并验证原生与 PTC 会话装配替换生效。

**Independent Test**: 运行 `pnpm vitest run tests/job-background-wait.test.ts`，验证 `replaceJobRule` 与 `apply` 将 `tool:jobs` 段替换为更新后的 `JOB_WAIT_RULE`，段名、数量与位置不变且宿主原文不再出现。

### Tests for User Story 1

- [X] T002 [US1] 审查并运行 `tests/job-background-wait.test.ts`，确认 `replaceJobRule`、`apply` 与 PTC `tools:sdk` 替换行为用例覆盖完整且不含提示词静态原文断言

### Implementation for User Story 1

- [X] T003 [US1] 更新 `src/job-background-wait/rule.ts` 中的 `JOB_WAIT_RULE` 常量与注释，按 `specs/110-job-hang-timeout/spec.md` FR-003 定稿重构前三条规则并保留后三条

**Checkpoint**: `JOB_WAIT_RULE` 已定稿且 User Story 1 单测通过；提交本阶段 commit。

---

## Phase 3: User Story 2 - 既有注入隔离、job_output 裁剪与停用回退回归确认 (Priority: P2)

**Goal**: 验证不可见工具会话豁免、`job_output` 参数裁剪、执行前剥离越界参数与停用无损回退零回归。

**Independent Test**: 运行 `pnpm vitest run tests/job-background-wait.test.ts`，确认全部隔离边界与影子同步用例通过。

### Tests for User Story 2

- [ ] T004 [US2] 运行 `tests/job-background-wait.test.ts`，验证不可见工具会话豁免、`job_output` 原生/PTC 影子同步与参数剥离、热替换重同步及停用回退用例全部通过

**Checkpoint**: 全部后台任务等待行为回归通过。

---

## Phase 4: Polish & Cross-Cutting Concerns

**Purpose**: 宪章合规复核与全量质量门禁验证。

- [ ] T005 复核 `src/job-background-wait/rule.ts`、`tests/job-background-wait.test.ts` 与 `specs/110-job-hang-timeout/` 是否满足宪章原则 II、III、V（无静态文案原文断言、注释准确、仅含仓库相对路径）
- [ ] T006 运行 `pnpm format && pnpm run full-check`，确认类型检查、lint、源码单元测试、构建与产物打包测试全部通过且退出码为 0

**Checkpoint**: 全量质量门禁通过；提交收尾 commit。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: 可立即开始，确保 worktree 可执行测试与构建命令。
- **Phase 2 (US1)**: 依赖 Phase 1 完成，交付核心提示词更新（MVP）。
- **Phase 3 (US2)**: 依赖 Phase 2 完成，复核既有隔离与影子裁剪行为回归。
- **Phase 4 (Polish)**: 依赖 Phase 2 与 Phase 3 全部完成。

### Within Each Phase

- T002 先复核测试结构与宪章原则 II 合规性，再由 T003 更新 `src/job-background-wait/rule.ts`。
- 每个实施阶段完成后更新 `[X]` 勾选并提交对应 commit。

## Implementation Strategy

### MVP First (User Story 1)

1. 执行 Phase 1（T001）确保本地依赖就绪并完成 Phase 2（T002 → T003），提交阶段 commit。
2. 执行 Phase 3（T004）与 Phase 4（T005 → T006），完成全量回归与质量门禁验证并提交收尾 commit。
