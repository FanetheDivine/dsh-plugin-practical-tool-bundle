---
description: "Task list for syncing template release polling scripts and quiet build/dev output"
---

# Tasks: 同步模板发布轮询与静默构建配置

**Input**: Design documents from `/specs/097-sync-template-updates/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `quickstart.md`

**Organization**: Tasks are grouped by user story to enable independent implementation and verification of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2)
- Include exact file paths in descriptions

## Phase 1: User Story 1 - 发版技能脚本内聚与 npm 版本自动轮询 (Priority: P1) 🎯 MVP

**Goal**: 将 `wait-ci-run.sh` 迁入 `.dsh/skills/release/scripts/`，新增 `wait-npm-version.sh`，并同步更新 `.dsh/skills/release/SKILL.md` 与 `docs/development.md`。

**Independent Test**: 使用模拟 `WORKTREE_GH` 与 `NPM_BIN` 在非 TTY 下验证 `.dsh/skills/release/scripts/wait-ci-run.sh` 与 `.dsh/skills/release/scripts/wait-npm-version.sh` 的启动、变化、零输出周期、错误重试与终态退出码，并核对两处文档引用一致。

### Implementation for User Story 1

- [X] T001 [US1] 将 `.specify/scripts/wait-ci-run.sh` 移动到 `.dsh/skills/release/scripts/wait-ci-run.sh` 并设为可执行
- [X] T002 [P] [US1] 新增 `.dsh/skills/release/scripts/wait-npm-version.sh`（动态读取 `package.json` 包名与版本，支持 `--interval`/`--timeout`/`--max-errors` 与 `NPM_BIN`）并设为可执行
- [X] T003 [P] [US1] 更新 `.dsh/skills/release/SKILL.md`：改用 `./scripts/wait-ci-run.sh <run-id>` 与 `./scripts/wait-npm-version.sh`，更新失败处理表的「npm 版本轮询超时」说明
- [X] T004 [P] [US1] 更新 `docs/development.md`：从「维护 worktree 与轮询脚本」节移除 `wait-ci-run.sh` 条目
- [X] T005 [US1] 在临时目录用模拟 `NPM_BIN` 与 `WORKTREE_GH` 验证 `.dsh/skills/release/scripts/wait-npm-version.sh` 与 `.dsh/skills/release/scripts/wait-ci-run.sh` 的正常匹配、状态变化、超时与连续错误边界（测试后清理临时目录）

**Checkpoint**: User Story 1 独立可用并验证通过。

---

## Phase 2: User Story 2 - `pnpm dev` 与 `pnpm build` 收紧 `tsdown` 构建日志噪音 (Priority: P1)

**Goal**: 为 `package.json` 的 `dev` 与 `build` 脚本中的 `tsdown` 增加 `--logLevel warn`，抑制 info 级构建噪音同时保留警告与错误。

**Independent Test**: 运行 `pnpm build` 确认 `tsdown` 阶段零 info 级横幅与体积表输出且产物与 `test:dist` 全部通过；验证构建失败或语法错误时可见报错与非零退出码。

### Implementation for User Story 2

- [X] T006 [US2] 更新 `package.json` 的 `scripts.dev`（`tsdown --watch --logLevel warn`）与 `scripts.build`（`tsdown --logLevel warn && tsc -p tsconfig.build.json && pnpm run test:dist --reporter=minimal --silent=passed-only`）
- [X] T007 [US2] 运行 `pnpm build` 验证 `tsdown` 阶段静默输出及产物与 `test:dist` 全部通过

**Checkpoint**: User Story 2 独立可用并验证通过。

---

## Phase 3: Polish & Cross-Cutting Concerns

**Purpose**: 补充变更日志并执行全量质量门禁与 `quickstart.md` 验收。

- [X] T008 [P] 更新 `CHANGELOG.md`：在 `## Unreleased` 的 `### Changed` 下记录本次模板同步两条更新
- [X] T009 运行 `pnpm format && pnpm run full-check` 与 `specs/097-sync-template-updates/quickstart.md` 验收，确认退出码为 0

---

## Dependencies & Execution Order

- **Phase 1 (US1)** 与 **Phase 2 (US2)** 相互独立，可按优先级顺序依次实施并各自提交。
- **Phase 3 (Polish)** 依赖 Phase 1 与 Phase 2 全部完成。
