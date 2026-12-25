# Tasks: 精简各功能行描述文案

**Input**: Design documents from `/specs/109-simplify-row-desc/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `quickstart.md`

## Phase 1: User Story 1 - 对齐英文行元数据、用户文档与实机定位 (Priority: P1) 🎯 MVP

**Goal**: 以用户提交 `52342ed` 的 `rows/*/locale/zh.json` 为事实源，完成 6 个变更功能行的英文元数据对齐、`README.md` 功能标题同步及实机脚本按钮定位修正，并通过全量质量门禁。

**Independent Test**: `pnpm format && pnpm run full-check` 以退出码 `0` 通过（含 `tests/package-pack.test.ts` 对全量 `rows/*/locale/*.json` 导出与进包的回归校验）。

### Implementation for User Story 1

- [X] T001 [P] [US1] 更新英文行元数据：`rows/agent-optimization/locale/en.json`、`rows/claude-skills/locale/en.json`、`rows/official-features/locale/en.json`、`rows/perf-optimization/locale/en.json`、`rows/sidebar-file-tools/locale/en.json` 与 `rows/sweeper/locale/en.json` 对齐 `spec.md` FR-001 约定的标题与精简单句描述
- [X] T002 [P] [US1] 同步用户文档与实机定位：更新 `README.md` 章节标题为 `## Agent 优化` 与 `## Claude Skill`，并更新 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 第 1103 行按钮定位为 `'配置 Agent 优化'`
- [X] T003 [US1] 运行 `pnpm format && pnpm run full-check` 验证类型检查、Biome lint、源码单测、构建与 `tests/package-pack.test.ts` 打包回归全部以退出码 `0` 通过（依赖 T001、T002）

**Checkpoint**: 全部功能行中英文元数据对齐完成，源码、构建与打包全量门禁通过。

---

## Phase 2: Polish, Isolated Real-Device Verification & Release Prep

**Purpose**: 在四重隔离真实 DSH 宿主中完成全量端到端验证，补充变更日志并执行最终交付检查。

- [ ] T004 执行 `.dsh/skills/real-device-test/SKILL.md` 四重隔离实机验证（`setup-env.sh`、`run-test.mjs`、`gui-up.sh`、`browser-test.mjs`、`gui-down.sh --clean`），核对 `E3`（「配置 Agent 优化」）、`E5` 与 `C4`（控制台零报错）等全部用例通过并审视 `e5-row-icons-page.png` 实机截图
- [ ] T005 按 `.specify/constitution.md` 原则 III 在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次各功能行标题与描述精简条目
- [ ] T006 对照 `.specify/constitution.md` 原则 II、IV、V 复核全部变更与测试范围，并再次运行 `pnpm format && pnpm run full-check` 确认退出码为 `0`

---

## Dependencies & Execution Order

- **Phase 1 (US1)**: T001 与 T002 可并行执行 → T003。
- **Phase 2 (Polish)**: 依赖 Phase 1 完成；T004 → T005 → T006。
- **MVP Scope**: Phase 1 即完成全部英文元数据对齐、文档标题同步、实机定位修复并通过打包门禁；Phase 2 完成真实 DSH 宿主端到端验收与交付收口。
