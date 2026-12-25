# Tasks: 优化功能行图标

**Input**: Design documents from `/specs/113-optimize-feature-icons/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

## Phase 1: User Story 1 - 更新「简洁模式」功能行图标 (Priority: P1) 🎯 MVP

**Goal**: 将 `rows/lite-preset/icon.svg` 等比放大至 33×33 并同步缩放四色渐变，保持无底板 Gemini 四角星风格与列表行体量平衡。

**Independent Test**: `pnpm format && pnpm run full-check` 通过（含 `tests/package-pack.test.ts` 对 `./lite-preset/icon` 导出与进包的校验）。

### Implementation for User Story 1

- [X] T001 [US1] 按 `specs/113-optimize-feature-icons/data-model.md`（`LitePresetIcon.filePath`、`LitePresetIcon.canvas`、`LitePresetIcon.accessibility`、`LitePresetIcon.geometry`、`LitePresetIcon.gradients`、`LitePresetIcon.sizeLimit`）更新 `rows/lite-preset/icon.svg` 为 33×33 等比放大的无底板四色四角星
- [X] T002 [US1] 校验 `package.json` 的 `./lite-preset/icon` 导出与 `rows/lite-preset/locale/zh.json`、`rows/lite-preset/locale/en.json` 行元数据有效，并运行 `pnpm run build` 验证 `tests/package-pack.test.ts` 通过

**Checkpoint**: 「简洁模式」功能行图标已更新并通过打包校验。

---

## Phase 2: User Story 2 - 更新「Agent 优化」功能行图标 (Priority: P1)

**Goal**: 将 `rows/agent-optimization/icon.svg` 替换为无底板暖橙 8 齿精密齿轮与右上紫蓝 AI 四角星芒的组合图形，准确涵盖工具、提示词与执行优化能力。

**Independent Test**: `pnpm run build` 通过（含 `tests/package-pack.test.ts` 对 `./agent-optimization/icon` 导出与进包的校验）。

### Implementation for User Story 2

- [X] T003 [US2] 按 `specs/113-optimize-feature-icons/data-model.md`（`AgentOptimizationIcon.filePath`、`AgentOptimizationIcon.canvas`、`AgentOptimizationIcon.accessibility`、`AgentOptimizationIcon.geometry`、`AgentOptimizationIcon.gradients`、`AgentOptimizationIcon.sizeLimit`）更新 `rows/agent-optimization/icon.svg` 为暖橙 8 齿精密齿轮搭配紫蓝 AI 四角星芒
- [X] T004 [US2] 校验 `package.json` 的 `./agent-optimization/icon` 导出与 `rows/agent-optimization/locale/zh.json`、`rows/agent-optimization/locale/en.json` 行元数据有效，并运行 `pnpm run build` 验证 `tests/package-pack.test.ts` 通过

**Checkpoint**: 「Agent 优化」功能行图标已更新并通过打包校验。

---

## Phase 3: User Story 3 - 更新「体验优化」功能行图标 (Priority: P1)

**Goal**: 将 `rows/experience-optimization/icon.svg` 替换为 25×25 蓝靛渐变圆角底板与三轨纯白精密调节滑块，准确传达体验打磨与精细调优定位。

**Independent Test**: `pnpm run build` 通过（含 `tests/package-pack.test.ts` 对 `./experience-optimization/icon` 导出与进包的校验）。

### Implementation for User Story 3

- [X] T005 [US3] 按 `specs/113-optimize-feature-icons/data-model.md`（`ExperienceOptimizationIcon.filePath`、`ExperienceOptimizationIcon.canvas`、`ExperienceOptimizationIcon.accessibility`、`ExperienceOptimizationIcon.geometry`、`ExperienceOptimizationIcon.gradients`、`ExperienceOptimizationIcon.sizeLimit`）更新 `rows/experience-optimization/icon.svg` 为蓝靛圆角底板三轨纯白精密调节滑块
- [X] T006 [US3] 校验 `package.json` 的 `./experience-optimization/icon` 导出与 `rows/experience-optimization/locale/zh.json`、`rows/experience-optimization/locale/en.json` 行元数据有效，并运行 `pnpm run build` 验证 `tests/package-pack.test.ts` 通过

**Checkpoint**: 三个目标功能行图标均已更新，同时「小工具」与「官方插件配置」图标保持不变。

---

## Phase 4: Polish、四重隔离实机验证与交付收口

**Purpose**: 在四重隔离真实 DSH 宿主中验证 5 个功能行图标渲染效果，补充变更日志，复核宪章合规并通过全量门禁。

- [ ] T007 按 `.dsh/skills/real-device-test/SKILL.md` 执行四重隔离实机测试，验证 `E5 插件明细页按目标顺序展示五行且图标互不重复` 与 `C4 控制台无 error` 通过，并审视实机截图 `plugin-rows-list.png`
- [ ] T008 按 `.specify/constitution.md` 原则 III 在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次功能行图标优化条目
- [ ] T009 对照 `.specify/constitution.md` 原则 II、IV、V 复核变更与测试范围，并运行 `pnpm format && pnpm run full-check` 确认退出码为 0

---

## Dependencies & Execution Order

- **Phase 1 (US1)**: T001 → T002。
- **Phase 2 (US2)**: T003 → T004（与 US1 修改不同 SVG 文件，可独立交付）。
- **Phase 3 (US3)**: T005 → T006（与 US1/US2 修改不同 SVG 文件，可独立交付）。
- **Phase 4 (Polish)**: 依赖 Phase 1–3 完成；T007 → T008 → T009。
- **MVP Scope**: Phase 1 即完成首个功能行图标优化并通过打包回归；Phase 1–3 完成后在 Phase 4 执行隔离实机端到端验收与交付收口。
