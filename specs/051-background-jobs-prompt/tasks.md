---
description: "Task list for 简洁模式系统提示词缺陷修复"
---

# Tasks: 简洁模式系统提示词缺陷修复

**Input**: Design documents from `/specs/051-background-jobs-prompt/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: 规格要求单元测试与真机验证，全部故事都包含测试任务。

**Organization**: 任务按用户故事拆分，每个阶段对应一个 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 不同文件且无依赖时可并行
- **[Story]**: 对应 spec.md 的用户故事编号

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 准备 worktree 依赖

- [x] T001 在 worktree 根目录运行 `pnpm install`，依据 `package.json` 与 `pnpm-lock.yaml` 安装测试与构建依赖

---

## Phase 2: Foundational (Blocking Prerequisites)

无共享阻塞任务；用户故事 1 与用户故事 2 可独立实现。

---

## Phase 3: User Story 1 - 简洁模式会话出现后台任务等待规则 (Priority: P1) 🎯 MVP

**Goal**: `job-background-wait` 按当前宿主 `toolStep.declarations` 与 PTC `tools:sdk` 绑定判定可见 job 工具，把 `tool:jobs` 段替换为 `## Background jobs` 规则。

**Independent Test**: 运行 `tests/job-background-wait.test.ts`，装配上下文带 job 工具声明或 PTC SDK 顶层声明时 `tool:jobs` 文本等于规则常量，无声明时保持原文。

### Tests for User Story 1

- [x] T002 [P] [US1] 更新 `tests/job-background-wait.test.ts` 的装配上下文样板为 `toolStep.declarations`，补充简洁模式可见 job 工具时替换规则与无 `toolStep` 时保持原文的断言

### Implementation for User Story 1

- [x] T003 [US1] 修改 `src/job-background-wait/index.ts`：读取 `context.toolStep.declarations` 的工具名与 PTC `tools:sdk` 段的顶层工具声明判定 `job_output`、`job_list`、`job_kill`，替换 `tool:jobs` 段文本，移除 `toolSet` 类型
- [x] T004 [US1] 运行 `pnpm test:code --reporter=verbose tests/job-background-wait.test.ts` 并确认通过

**Checkpoint**: 简洁模式与普通会话的后台任务规则恢复注入

---

## Phase 4: User Story 2 - Windows 会话只保留一套退出码说明 (Priority: P2)

**Goal**: `bash-instead-of-pwsh` 在替换生效会话的系统提示词装配中把 `tool:bash` 段文本置空，保留 `tool:pwsh` 段。

**Independent Test**: 运行 `tests/bash-instead-of-pwsh.test.ts`，替换生效 agent 的装配结果中 `tool:bash` 文本为空且 `tool:pwsh` 不变；非替换 agent 与停用后保持原文。

### Tests for User Story 2

- [x] T005 [P] [US2] 扩展 `tests/bash-instead-of-pwsh.test.ts`，新增 `tool:bash` 与 `tool:pwsh` 段落样板，覆盖生效会话置空、非替换会话原样、模式切换与卸载恢复
- [x] T006 [P] [US2] 新增 `src/bash-instead-of-pwsh/prompt.ts`：提供纯函数把 `tool:bash` 段文本置空，保留其余字段、段落、`contexts` 与 `variables`

### Implementation for User Story 2

- [x] T007 [US2] 修改 `src/bash-instead-of-pwsh/index.ts`：`inject` 增加 `systemPrompt`，在 `host.effect` 中注册并释放 `system-prompt/assemble` 瀑布监听，按 `context.agent` 与生效替换状态表决定是否置空
- [x] T008 [US2] 运行 `pnpm test:code --reporter=verbose tests/bash-instead-of-pwsh.test.ts` 并确认通过

**Checkpoint**: Windows 替换生效会话只保留 `tool:pwsh` 的退出码说明

---

## Phase 5: User Story 3 - 其他普通预设与自定义预设同样获得规则 (Priority: P2)

**Goal**: 验证并锁定后台任务规则不依赖预设 id，覆盖标准、`ptc`、自建与宿主任务类会话。

**Independent Test**: `tests/job-background-wait.test.ts` 中多预设作用域均得到同一规则，不可见 job 工具会话保持原文。

- [x] T009 [US3] 在 `tests/job-background-wait.test.ts` 补充多预设、PTC SDK 绑定与不可见工具场景断言，确认标准、`ptc`、`lite`、自建与任务类会话一致
- [x] T010 [US3] 运行 `pnpm test:code --reporter=verbose tests/job-background-wait.test.ts` 并确认通过

**Checkpoint**: 规则注入与预设 id 无关

---

## Phase 6: User Story 4 - 停用行与特殊预设保持原有边界 (Priority: P2)

**Goal**: 锁定停用回退、完整提示词预设、旁路装配与工具行为不变等边界。

**Independent Test**: 两个测试文件覆盖停用释放、重新启用、`tool:jobs` 缺失不新增段落、非替换会话与工具集不变。

- [x] T011 [P] [US4] 在 `tests/job-background-wait.test.ts` 与 `tests/bash-instead-of-pwsh.test.ts` 复核并补充停用回退、重新启用、缺失段落不新增、旁路装配与副作用边界断言
- [x] T012 [US4] 运行 `pnpm test:code --reporter=verbose tests/job-background-wait.test.ts tests/bash-instead-of-pwsh.test.ts` 并确认通过

**Checkpoint**: 两行启停与特殊预设边界完整

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 文档同步、质量门禁与真机验证

- [x] T013 [P] 更新 `docs/how-it-works.md`：后台任务行按 `toolStep.declarations` 与 PTC SDK 绑定判定；替换行补充置空 `tool:bash` 段机制
- [x] T014 [P] 更新 `docs/known-risks.md`：记录后台任务行对 `toolStep`、PTC `tools:sdk` 段与段名的依赖，以及退出码去重对宿主段名、文案与 Windows 被杀进程标记的依赖
- [x] T015 [P] 更新 `CHANGELOG.md` 的 Unreleased 条目，并核对 `README.md` 功能简介是否需要调整
- [x] T016 运行 `pnpm format && pnpm check` 与 `pnpm build`，修复全部问题
- [x] T017 使用 `.dsh/skills/real-device-test/` 流程在 Windows 真实宿主验证简洁模式、标准模式、PTC 与极简模式系统提示词，写入 `specs/051-background-jobs-prompt/real-device-report.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- Setup（Phase 1）完成后可开始全部用户故事
- US1（Phase 3）与 US2（Phase 4）相互独立，可并行
- US3（Phase 5）与 US4（Phase 6）依赖 US1 与 US2 的实现与测试
- Polish（Phase 7）依赖全部用户故事

### User Story Dependencies

- **US1**：无前置故事
- **US2**：无前置故事
- **US3**：依赖 US1
- **US4**：依赖 US1 与 US2

### Parallel Opportunities

- T002 与 T003 可按先测后改顺序执行
- T005 与 T006 可并行
- T013、T014、T015 可并行

## Implementation Strategy

### MVP First

1. 完成 Phase 1
2. 完成 Phase 3（US1），独立验证简洁模式后台任务规则
3. 完成 Phase 4（US2），独立验证 Windows 退出码去重
4. 补齐 US3、US4 测试与 Phase 7 文档、门禁与真机验证

每个 Phase 完成后提交一个 commit。
