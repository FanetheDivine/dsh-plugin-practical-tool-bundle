---
description: "Task list for syncing template v0.0.5 workflow and real-device-test updates"
---

# Tasks: 同步模板 v0.0.5 工作流与实机脚本更新

**Input**: Design documents from `specs/106-sync-template-005/`

**Prerequisites**: `plan.md` (required), `spec.md` (required), `research.md`, `quickstart.md`

**Organization**: Organized by User Story (`US1` workflow & polling scripts, `US2` real-device-test scripts preserving plugin customizations, `US3` direct invocation docs, executable permissions & changelog), followed by final verification.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., `US1`, `US2`, `US3`)
- Include exact file paths in descriptions

## Phase 1: Setup & Foundational

**Purpose**: 核对目标脚本现状、Git 索引权限与本插件定制清单

- [X] T001 确认 `.specify/scripts/`、`.dsh/skills/release/scripts/wait-ci-run.sh`、`.dsh/skills/real-device-test/` 与 `CHANGELOG.md` 现状与 `specs/106-sync-template-005/research.md` 记录一致

---

## Phase 2: User Story 1 - 加固工作流与 CI/PR 轮询脚本 (Priority: P1) 🎯 MVP

**Goal**: 同步工作流创建/清理防错、PR 评审基线与 bot 过滤以及单次 Node 循环解析，并补齐 `.specify/scripts/` 可执行位。

**Independent Test**: 在临时 Git 仓库与模拟 `WORKTREE_GH` 中验证 `create-worktree.sh`、`finish-worktree.sh`、`wait-pr-checks.sh`、`wait-pr-merge.sh` 与 `wait-ci-run.sh` 的行为、输出与退出码。

### Implementation for User Story 1

- [X] T002 [P] [US1] 在推送远程占号前检查目标 worktree 目录存在性并在路径冲突时释放已声明占号 in `.specify/scripts/create-worktree.sh`
- [X] T003 [P] [US1] 校验已注册关联 worktree、启用 `core.longpaths=true` 与重试版 `rmSync` 回退，并将 `--merged` 远程分支删除延后至本地清理之后（失败记录警告并退出 `5`）in `.specify/scripts/finish-worktree.sh`
- [X] T004 [P] [US1] 为 `.specify/scripts/sync-baseline.sh` 补齐 Git `100755` 可执行位 in `.specify/scripts/sync-baseline.sh`
- [X] T005 [P] [US1] 合并每轮状态解析为单次 Node 调用并补齐 Git `100755` 可执行位 in `.specify/scripts/wait-pr-checks.sh`
- [X] T006 [P] [US1] 记录初始 `reviewDecision` 基线、过滤 bot 评论并合并每轮状态解析为单次 Node 调用，同时补齐 Git `100755` 可执行位 in `.specify/scripts/wait-pr-merge.sh`
- [X] T007 [P] [US1] 合并每轮状态解析为单次 Node 调用 in `.dsh/skills/release/scripts/wait-ci-run.sh`

**Checkpoint**: 全部工作流与轮询脚本在临时仓库与模拟 `WORKTREE_GH` 下校验通过。

---

## Phase 3: User Story 2 - 简化实机测试脚本 CLI 并保留组合包定制 (Priority: P2)

**Goal**: 同步实机脚本 `#!/usr/bin/env bash`、`--help`、默认参数与 `gui-down.sh --clean` 安全清理，完整保留组合包定制。

**Independent Test**: 直接执行三个脚本 `--help` 退出 `0`，在隔离临时目录验证 `gui-down.sh --clean` 正常清理与越界拦截，并核对组合包定制未丢失。

### Implementation for User Story 2

- [X] T008 [P] [US2] 同步 `#!/usr/bin/env bash`、`--help`、`--profile` 与默认 `$PWD`，更新直调打印示例，并保留无根行 `config` 补丁、`src/sample.ts` 与 `export RDT_PRIMARY_REPO` 定制 in `.dsh/skills/real-device-test/scripts/setup-env.sh`
- [X] T009 [P] [US2] 同步 `#!/usr/bin/env bash`、`--help`、默认 `RDT_PROFILE` 与内部直调 `gui-down.sh`，并保留 `DSH_PRACTICAL_TOOLS_PROBE=1` 注入定制 in `.dsh/skills/real-device-test/scripts/gui-up.sh`
- [X] T010 [P] [US2] 同步 `#!/usr/bin/env bash`、`--help`、默认 `RDT_PROFILE`、`--clean` 隔离不变量校验与删除逻辑，并补齐 Git `100755` 可执行位 in `.dsh/skills/real-device-test/scripts/gui-down.sh`
- [X] T011 [P] [US2] 更新第 19 行 `RDT_GUI_URL` 错误提示为直接调用路径并保留组合包全部浏览器用例 in `.dsh/skills/real-device-test/scripts/browser-test.mjs`
- [X] T012 [US2] 验证 `setup-env.sh --help`、`gui-up.sh --help`、`gui-down.sh --help` 与 `gui-down.sh --clean` 正常清理及安全拦截行为（依赖 T008–T011）

**Checkpoint**: 实机测试脚本直接调用、安全清理与组合包定制全部验证通过。

---

## Phase 4: User Story 3 - 统一直接执行命令文档、Git 可执行位与变更记录 (Priority: P3)

**Goal**: 更新 `real-device-test` 文档移除 `bash` 前缀并同步 `--clean` 说明，确认全部 `.sh` 文件权限为 `100755`，并在 `CHANGELOG.md` 记录本次同步。

**Independent Test**: 核对 `git ls-files -s -- '*.sh'` 全为 `100755`，检查 `.dsh/skills/real-device-test/` 文档命令块与 `CHANGELOG.md` 条目完整准确。

### Implementation for User Story 3

- [X] T013 [P] [US3] 更新阶段 1/3/4 命令块与 `--clean` 说明并保留组合包验证表及环境变量说明 in `.dsh/skills/real-device-test/SKILL.md`
- [X] T014 [P] [US3] 更新 `setup-env.sh --export` 命令示例移除冗余 `bash` 前缀与参数 in `.dsh/skills/real-device-test/references/pitfalls.md`
- [X] T015 [P] [US3] 在 `## Unreleased` 下补充同步模板 `v0.0.5` 工作流与实机脚本变更条目 in `CHANGELOG.md`
- [X] T016 [US3] 核对 `git ls-files -s -- '*.sh'` 全部模式为 `100755` 且 `.dsh/` 与 `.specify/` 无冗余 `bash` 引导调用（依赖 T002–T014）

**Checkpoint**: 文档示例、权限位与变更记录全部对齐。

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: 宪章逐条核对与全量质量门禁

- [X] T017 对照 `.specify/constitution.md` 原则 II、III、IV、V、VII 审查本次全部改动与脚本输出契约
- [X] T018 运行 `pnpm format && pnpm run full-check` 并执行 `specs/106-sync-template-005/quickstart.md` 全部验收步骤

---

## Dependencies & Execution Order

- **Phase 1**: 无前置依赖，完成后即可并行推进 Phase 2 与 Phase 3。
- **Phase 2 (US1)**: `T002`–`T007` 互不冲突，可并行实施。
- **Phase 3 (US2)**: `T008`–`T011` 可并行实施，`T012` 依赖 `T008`–`T011`。
- **Phase 4 (US3)**: `T013`–`T015` 可并行实施，`T016` 依赖前置脚本与文档更新完成。
- **Phase 5 (Polish)**: `T017`–`T018` 依赖 Phase 2–4 全部完成。

## Implementation Strategy

### MVP Scope

Phase 2 (`US1`) 可独立完成并验证工作流与轮询脚本加固；随后完成 Phase 3 (`US2`) 与 Phase 4 (`US3`) 实机脚本、文档与 `CHANGELOG.md` 同步，最后执行 Phase 5 全量门禁。
