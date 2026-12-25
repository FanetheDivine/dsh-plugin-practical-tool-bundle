# Tasks: 调整简洁模式功能行图标

**Input**: Design documents from `/specs/108-lite-preset-icon/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

## Phase 1: User Story 1 - 更新「简洁模式」功能行图标 (Priority: P1) 🎯 MVP

**Goal**: 将 `rows/lite-preset/icon.svg` 替换为无底板四色舒展四角星（`S2-R1` 方案），使插件列表行图标简洁、美观、Lite 且色彩均衡。

**Independent Test**: `pnpm format && pnpm run full-check` 通过（含 `tests/package-pack.test.ts` 对 `./lite-preset/icon` 导出与进包的校验）。

### Implementation for User Story 1

- [ ] T001 [US1] 按 `specs/108-lite-preset-icon/data-model.md`（`简洁模式行图标` 的画布尺寸 `36×36`、可访问性 `role="img"` 与 `<title>Concise mode preset</title>`、主图形 `26×26` 居中四角星 `<clipPath id="lite-clip">`、颜色层 `lite-blue`/`lite-red`/`lite-green`/`lite-yellow` 纯渐变无 `<filter>`、体积 `< 256 KiB`）更新 `rows/lite-preset/icon.svg`
- [ ] T002 [US1] 校验 `package.json` 的 `./lite-preset/icon` 导出与 `rows/lite-preset/locale/zh.json`、`rows/lite-preset/locale/en.json` 行元数据保持完整有效，运行 `pnpm format && pnpm run full-check` 验证打包回归测试 `tests/package-pack.test.ts` 通过

**Checkpoint**: `rows/lite-preset/icon.svg` 已更新，源码、构建与打包全量门禁通过。

---

## Phase 2: Polish, Isolated Real-Device Verification & Release Prep

**Purpose**: 在四重隔离的真实 DSH 宿主中验证 Plugins 页图标渲染，完成测试合规审查与变更日志记录。

- [ ] T003 执行 `.dsh/skills/real-device-test/SKILL.md` 四重隔离实机验证（`setup-env.sh`、`run-test.mjs`、`gui-up.sh`、`browser-test.mjs`、`gui-down.sh --clean`），核对 `E5 简洁模式与性能优化行显示不同图标` 与 `C4 控制台无 error` 通过，并人工审视实机截图 `e5-row-icons.png`
- [ ] T004 按 `.specify/constitution.md` 原则 III 在 `CHANGELOG.md` 的 `## Unreleased` 下补充本次图标调整条目
- [ ] T005 对照 `.specify/constitution.md` 原则 II、IV、V 复核变更与测试范围，并再次运行 `pnpm format && pnpm run full-check` 确认退出码为 0

---

## Dependencies & Execution Order

- **Phase 1 (US1)**: T001 → T002。
- **Phase 2 (Polish)**: 依赖 Phase 1 完成；T003 → T004 → T005。
- **MVP Scope**: Phase 1 即交付完整新图标资产并通过打包测试；Phase 2 完成真实 DSH 宿主端到端视觉验收与交付前收口。
