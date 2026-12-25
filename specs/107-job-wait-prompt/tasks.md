---

description: "Task list for updating background job wait prompt to single-wakeup rules"
---

# Tasks: 调整后台任务等待提示词

**Input**: Design documents from `/specs/107-job-wait-prompt/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `quickstart.md`

**Organization**: Tasks are grouped by user story so each story is independently implementable and testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2)
- Every task includes an exact file path

## Phase 1: User Story 1 - 按单次唤醒原则重构后台任务等待提示词 (Priority: P1) 🎯 MVP

**Goal**: 将 `JOB_WAIT_RULE` 更新为单次唤醒原则定稿文案，并按宪章原则 II 清理单测中的提示词静态原文断言。

**Independent Test**: 运行 `pnpm vitest run tests/job-background-wait.test.ts`，验证 `replaceJobRule` 与 `apply` 对原生及 PTC 会话正确将 `tool:jobs` 段替换为 `JOB_WAIT_RULE`，且无提示词静态文案逐字断言。

### Tests for User Story 1

- [X] T001 [US1] 更新 `tests/job-background-wait.test.ts`：移除逐字比对 `JOB_WAIT_RULE` 与 `JOB_OUTPUT_DESCRIPTION` 原文的静态文案断言用例，补充并确认 `replaceJobRule` 在原生与 PTC 场景下替换 `tool:jobs` 段、保持段名与顺序且清除宿主原文的行为覆盖

### Implementation for User Story 1

- [X] T002 [US1] 更新 `src/job-background-wait/rule.ts`：将 `JOB_WAIT_RULE` 更新为 `spec.md` FR-003 定稿的 6 条单次唤醒原则英文规则，并同步更新文件顶与常量注释

**Checkpoint**: `JOB_WAIT_RULE` 已定稿且 `tests/job-background-wait.test.ts` 全部通过；提交本阶段 commit。

---

## Phase 2: User Story 2 - 既有注入边界、job_output 裁剪与停用回退回归确认 (Priority: P2)

**Goal**: 核对不可见工具会话豁免、`job_output` 原生/PTC 影子裁剪与停用回退全部行为覆盖完整无回归。

**Independent Test**: 运行 `pnpm vitest run tests/job-background-wait.test.ts`，验证不可见会话原样返回、越界 `wait`/`timeout_ms` 剥离、热替换重同步与停用回退全部通过。

### Tests for User Story 2

- [ ] T003 [US2] 审查并运行 `tests/job-background-wait.test.ts`，核对不可见后台任务工具会话、`job_output` 影子参数剥离、PTC 绑定与停用回退用例均符合宪章原则 II 且全部通过

**Checkpoint**: 全部后台任务等待行为回归通过。

---

## Phase 3: Polish & Cross-Cutting Concerns

**Purpose**: 质量门禁、测试合规复核与公开引用核查。

- [ ] T004 复核 `src/job-background-wait/rule.ts`、`tests/job-background-wait.test.ts` 与 `specs/107-job-wait-prompt/` 是否满足宪章原则 II、III、V（无静态文案原文测试、注释简洁准确、仅含仓库相对路径）
- [ ] T005 运行 `pnpm format && pnpm run full-check`，确认类型检查、lint、源码单元测试、构建与产物打包测试全部通过且退出码为 0

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (US1)**: 可立即开始，完成核心提示词更新与单测对齐（MVP）。
- **Phase 2 (US2)**: 依赖 Phase 1 完成后的统一测试基线进行回归核验。
- **Phase 3 (Polish)**: 依赖 Phase 1 与 Phase 2 全部完成。

### Within Each Phase

- T001 先调整测试结构，再执行 T002 更新 `src/job-background-wait/rule.ts`。
- 阶段完成后统一验证并提交包含 `[X]` 勾选的 commit。

## Implementation Strategy

### MVP First (User Story 1)

1. 执行 Phase 1（T001 → T002），完成提示词定稿与测试合规对齐并提交 commit。
2. 执行 Phase 2（T003）与 Phase 3（T004 → T005），完成回归核查与 `pnpm format && pnpm run full-check` 全量验证并提交收尾 commit。
