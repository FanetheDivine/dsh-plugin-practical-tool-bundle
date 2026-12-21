# Tasks: change_workdir 无变化提示

**Input**: Design documents from `specs/085-workdir-noop-response/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/change-workdir-message.md, quickstart.md

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, `tests/`, `docs/` at repository root.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the worktree baseline before changing behavior.

- [X] T001 [P] 确认 `package.json` 脚本可用且 `tests/change-workdir.test.ts` 基线可运行。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 无独立基础设施任务；路径解析扩展与文案选择在同一 `change-workdir` 模块内完成，由 US1 直接交付。

---

## Phase 3: User Story 1 - 目录未变化时获得准确反馈 (Priority: P1) 🎯 MVP

**Goal**: 解析后的目标目录等于调用前当前目录时返回 `You are still in <cwd>. The workspace root is <workspace>.`，且不产生重复变更事件。

**Independent Test**: 在临时工作区子目录与根目录分别调用 `change_workdir` 传 `path: "."`、等价绝对路径或省略 `path`，断言消息字面量、`cwd`、`workspace` 与零事件。

### Tests for User Story 1

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [ ] T002 [US1] [Unit: Function I/O] 更新 `tests/change-workdir.test.ts`：将子目录 `path: "."` 与根目录重复调用断言改为精确无变化文案，并补充根目录 `path: "."`、子目录等价绝对路径与零变更事件用例。

### Implementation for User Story 1

- [ ] T003 [US1] [Unit: Function I/O] 在 `src/change-workdir/path.ts` 中复用 `resolveRelativeBase` 计算当前目录规范路径，并在 `ResolvedWorkspaceTarget` 与 `resolveWorkspaceTarget` 的所有成功分支返回 `currentPath`；无效或越界时回退 `workspacePath`。
- [ ] T004 [US1] [Unit: Function I/O] 在 `src/change-workdir/index.ts` 中新增 `formatUnchangedMessage(cwd, workspace)` 返回 `You are still in ${cwd}. The workspace root is ${workspace}.`，并在执行器中按 `targetPath === currentPath` 优先返回该文案，保持 `cwd` 与 `workspace` 载荷不变。

**Checkpoint**: User Story 1 可独立通过 `tests/change-workdir.test.ts` 中无变化场景验证。

---

## Phase 4: User Story 2 - 实际切换目录时保留原有反馈 (Priority: P2)

**Goal**: 目标与当前目录不同时继续按子目录变更和工作区复位返回原有提示，既有错误语义保持不变。

**Independent Test**: 从根目录切换到子目录返回 `Working directory changed`，从子目录复位返回 `Working directory reset to workspace root`，越界与缺失目录等错误码与消息不变。

### Tests for User Story 2

- [ ] T005 [US2] [Unit: Function I/O] 复核并补充 `tests/change-workdir.test.ts`：验证实际切换到子目录、复位到根目录、错误分支与越界调用均继续返回原有文案或错误码，且目录状态不变。

### Implementation for User Story 2

- [ ] T006 [US2] [Unit: Function I/O] 核对 `src/change-workdir/index.ts` 的消息分支顺序：仅 `targetPath === currentPath` 走无变化文案，其余保持工作区根复位与子目录变更文案，所有错误在 `workingDirectory.set()` 之前抛出。

**Checkpoint**: User Story 1 与 User Story 2 均通过 `tests/change-workdir.test.ts` 验证，既有行为无回归。

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: 文档同步、质量门禁与收尾核查。

- [ ] T007 [P] 更新 `docs/how-it-works.md` 工作区目录切换工具说明，补充目录未变化时的返回文案与不重复记录变更语义。
- [ ] T008 [P] 更新 `CHANGELOG.md` 的 `Unreleased / Fixed`，记录 `change_workdir` 无变化提示修复。
- [ ] T009 运行 `pnpm format && pnpm run full-check`，确认退出码为 0。
- [ ] T010 复核测试与脚本符合宪章原则 II、IV、VII，确认无前端或通信变更因此无需隔离实机测试。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，可立即开始。
- **Foundational (Phase 2)**: 无任务。
- **User Story 1 (Phase 3)**: 依赖 Setup；T002 测试先行，T003 → T004。
- **User Story 2 (Phase 4)**: 依赖 T004 完成消息选择后验证回归。
- **Polish (Phase 5)**: 依赖 US1 与 US2 完成；T007 与 T008 可并行。

### User Story Dependencies

- **User Story 1 (P1)**: 独立交付无变化提示。
- **User Story 2 (P2)**: 验证实际切换与错误分支不回归，依赖 US1 的消息选择实现。

### Within Each User Story

- 测试先写并确认失败，再实现。
- 路径解析层 `path.ts` 先返回 `currentPath`，执行器 `index.ts` 再使用它选择消息。
- 完成核心实现后更新文档并运行质量门禁。

### Parallel Opportunities

- T001 独立确认基线。
- T007 与 T008 修改不同文件，可并行。
- 单个测试文件 `tests/change-workdir.test.ts` 内的 T002 与 T005 按顺序执行以避免冲突。

---

## Parallel Example: Phase 5

```bash
# 可并行更新文档与变更记录：
Task: "更新 docs/how-it-works.md 工作区目录切换工具说明"
Task: "更新 CHANGELOG.md Unreleased / Fixed"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. 完成 T001。
2. 完成 T002 → T003 → T004，运行 `tests/change-workdir.test.ts` 验证无变化提示。
3. 完成 T005 与 T006 验证既有行为无回归。
4. 完成 T007～T010 文档与全量质量门禁。

### Incremental Delivery

1. 先写无变化场景测试并确认失败。
2. 扩展路径解析返回 `currentPath`，再实现消息选择。
3. 验证实际切换与错误分支。
4. 同步文档与 CHANGELOG，通过 `pnpm format && pnpm run full-check`。

---

## Notes

- [P] 任务位于不同文件且无未完成依赖。
- 本次不涉及前端、DOM、宿主装载或前后端通信，无隔离实机任务。
- 每个实施阶段完成后按任务勾选并提交。
