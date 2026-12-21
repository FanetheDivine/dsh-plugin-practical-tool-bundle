# Tasks: 迁移插件模板 Spec Kit 流程与技能集

**Input**: Design documents from `/specs/087-sync-template-spec-skills/`

**Prerequisites**: plan.md (required), spec.md (required), research.md, quickstart.md

**Organization**: Tasks are grouped by phase and user story to enable independent implementation, commit isolation, and verification.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)

## Phase 1: User Story 1 - 对齐 `.specify/templates/` 模板布局与 `research-template.md` (Priority: P1) 🎯 MVP

**Goal**: 移除 `checklist-template.md`，新增 `research-template.md`，并同步 `spec-template.md` 与 `plan-template.md` 为模板仓库最新版本。

**Independent Test**: 比对 `.specify/templates/` 全部 5 个文件与模板仓库，diff 为空且无 `checklist-template.md`。

- [X] T001 [US1] 删除已废弃的 `.specify/templates/checklist-template.md`
- [X] T002 [P] [US1] 新增 `.specify/templates/research-template.md` 对齐模板仓库
- [X] T003 [P] [US1] 更新 `.specify/templates/spec-template.md` 与 `.specify/templates/plan-template.md` 对齐模板仓库
- [X] T004 [US1] 验证 `.specify/templates/` 共 5 个文件与模板仓库零差异

**Checkpoint**: `.specify/templates/` 完全对齐模板，独立提交本阶段。

---

## Phase 2: User Story 2 - 迁移模板 `.dsh/skills/speckit-*` 全部技能并对齐差异 (Priority: P1)

**Goal**: 移除 `speckit-checklist`，将 11 个 `.dsh/skills/speckit-*` 技能逐字节对齐模板仓库，并核验 `release` 与 `real-device-test` 包级保留内容完好。

**Independent Test**: 比对 `.dsh/skills/speckit-*` 共 11 个目录与模板仓库零差异，无 `speckit-checklist`。

- [X] T005 [US2] 删除已废弃的 `.dsh/skills/speckit-checklist/SKILL.md` 及目录
- [X] T006 [P] [US2] 覆盖同步 `.dsh/skills/speckit-specify/SKILL.md`、`.dsh/skills/speckit-clarify/SKILL.md`、`.dsh/skills/speckit-plan/SKILL.md`、`.dsh/skills/speckit-tasks/SKILL.md`
- [X] T007 [P] [US2] 覆盖同步 `.dsh/skills/speckit-analyze/SKILL.md`、`.dsh/skills/speckit-constitution/SKILL.md`、`.dsh/skills/speckit-converge/SKILL.md`、`.dsh/skills/speckit-implement/SKILL.md`
- [X] T008 [P] [US2] 覆盖同步 `.dsh/skills/speckit-intake/SKILL.md`、`.dsh/skills/speckit-worktree-create/SKILL.md`、`.dsh/skills/speckit-worktree-finish/SKILL.md`
- [X] T009 [US2] 验证 11 个 `.dsh/skills/speckit-*` 技能与模板零差异，且 `.dsh/skills/release/SKILL.md` 与 `.dsh/skills/real-device-test/` 保留包名与组合包用例

**Checkpoint**: `.dsh/skills/` 全部对齐完成，独立提交本阶段。

---

## Phase 3: User Story 3 - 同步 `AGENTS.md`、`docs/development.md` 与 `CHANGELOG.md` 流程文档 (Priority: P2)

**Goal**: 将 `AGENTS.md`、`docs/development.md` 的 Spec Kit 主流程、提交规则、维护说明与文件地图对齐模板，并在 `CHANGELOG.md` 记录变更。

**Independent Test**: 核对 `AGENTS.md` 与 `docs/development.md` 与新技能、新模板完全一致，且 `specs/`/`changelogs/` 外无旧流程残留引用。

- [ ] T010 [P] [US3] 更新 `AGENTS.md` 的 `# 开发流程`（`## 主流程`、`## 关于 issue 的说明`、`## 提交规则`）与索引描述对齐模板
- [ ] T011 [P] [US3] 更新 `docs/development.md` 的 `## Spec Kit 流程`、`## 维护 Spec Kit 流程` 与 `## 文件地图` 对齐模板
- [ ] T012 [US3] 在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次迁移变更记录

**Checkpoint**: 流程文档与变更日志同步完成，独立提交本阶段。

---

## Phase 4: Polish & Final Verification

**Purpose**: 全量门禁检查与残留引用校验

- [ ] T013 校验 `specs/` 与 `changelogs/` 之外无 `speckit-checklist`、`checklist-template`、`Open Decisions`、`Review Record` 与本机绝对路径残留
- [ ] T014 运行 `pnpm format && pnpm run full-check` 并确认退出码为 0 且 `git diff origin/main -- src/` 为空
- [ ] T015 按 `quickstart.md` 完成全部检查项复核并提交最终验证勾选

---

## Dependencies & Execution Order

- **Phase 1 (US1)** 与 **Phase 2 (US2)** 互不阻塞，按顺序每阶段独立 commit。
- **Phase 3 (US3)** 依赖 Phase 1 与 Phase 2 的文件名与流程口径确定，独立 commit。
- **Phase 4 (Polish)** 依赖 Phase 1–3 全部完成。
