---
description: "升级 DSH 依赖到 0.3.0-rc.2 的任务清单"
---

# Tasks: 升级 DSH 依赖到 `0.3.0-rc.2`

**Input**: Design documents from `specs/047-upgrade-dsh-deps/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事分阶段组织；`AGENTS.md` 规定每个阶段对应一个 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行任务（不同文件、无未完成前置依赖）
- **[Story]**: 所属用户故事（`US1`、`US2`、`US3`）

---

## Phase 1: User Story 1 - 在 DSH `0.3.0-rc.2` 上完整使用插件 (Priority: P1) 🎯 MVP

**Goal**: 将全部 `@deepseek-ai/dsh-*` 依赖、豁免列表与锁文件对齐到 `0.3.0-rc.2`，确保插件可在新版宿主安装。

**Independent Test**: `pnpm install` 与 `pnpm peers check` 退出码为 0，且 `pnpm vitest run --project code tests/dependency-versions.test.ts` 通过。

- [x] T001 [US1] 更新 `package.json` 的 `peerDependencies` 与 `devDependencies` 中全部 `@deepseek-ai/dsh-*` 依赖为 `0.3.0-rc.2`
- [x] T002 [P] [US1] 更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，将全部 `@deepseek-ai/dsh-*` 条目更新为 `@0.3.0-rc.2` 并清理旧版本条目
- [x] T003 [US1] 运行 `pnpm install` 刷新 `pnpm-lock.yaml`，按解析结果补齐豁免列表，然后运行 `pnpm peers check` 与 `pnpm vitest run --project code tests/dependency-versions.test.ts`（依赖 T001、T002）

**Checkpoint**: 依赖树安装成功且版本一致性测试通过，提交 Phase 1 commit。

---

## Phase 2: User Story 2 - 升级后的预设与既有功能保持可用 (Priority: P2)

**Goal**: 修复 `0.3.0-rc.2` 引起的类型、构建、测试或运行时兼容问题，保持全部功能与简洁模式预设可用。

**Independent Test**: `pnpm format && pnpm check && pnpm build` 退出码均为 0。

- [x] T004 [US2] 运行 `pnpm format && pnpm check && pnpm build`，根据报错定位受影响文件（`src/`、`tests/`、`cordis.patch.yml`、`tsdown.config.ts` 或 `vitest.config.ts`）
- [x] T005 [US2] 按 T004 结果适配 `src/` 与配置文件中的不兼容点，并同步在 `tests/` 补充或更新对应测试
- [x] T006 [US2] 更新受影响的归属文档（`docs/known-risks.md`、`docs/development.md` 等），并复核全部跟踪文件仅含公网 URL 与仓库内路径

**Checkpoint**: 本地全量检查与构建全部通过，提交 Phase 2 commit。

---

## Phase 3: User Story 3 - 升级结果清晰可验证 (Priority: P3)

**Goal**: 在真实 DSH 宿主完成 `0.3.0-rc.2` 实机验证并交付报告，等待用户验收。

**Independent Test**: 实机报告覆盖装载、路由、前端与宿主漂移，全部用例通过。

- [x] T007 [US3] 加载 `real-device-test` 技能，在 `@deepseek-ai/dsh@0.3.0-rc.2` 隔离宿主执行装载、路由、前端与宿主漂移验证，并生成 `specs/047-upgrade-dsh-deps/real-device-report.md`
- [x] T008 [US3] 运行 `pnpm format && pnpm check && pnpm build` 复核最终状态，交付变更版本号与实机报告，等待用户验收后再合并 PR

**Checkpoint**: 实机报告与最终验证完成，提交 Phase 3 commit。

---

## Dependencies & Execution Order

- **Phase 1 (US1)** → **Phase 2 (US2)** → **Phase 3 (US3)**
- Phase 1 内 T001 与 T002 可并行，之后执行 T003。
- Phase 2 内 T004 完成后执行 T005 与 T006。
- Phase 3 内 T008 依赖 T007。

## Notes

- 每个 Phase 完成后分别提交 commit。
- 实机测试与 PR 合并按规格 D-002 执行，合并等待用户验收。
