---
description: "Task list for 081-path-bar-copy implementation"
---

# Tasks: 顶部路径栏常驻输入与选区复制

**Input**: Design documents from `specs/081-path-bar-copy/`

**Prerequisites**: plan.md (Approved), spec.md (Approved), research.md, data-model.md, quickstart.md

**Tests**: 在 `tests/client-sidebar-file-ops.test.ts` 同步补充并回归路径栏常驻输入、选区与重置逻辑、样式两态及 DOM 观察器测试。

**Organization**: 按实施阶段分组，每个阶段完成后勾选本阶段 `[X]` 并形成 1 个独立实施 commit。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可在同一阶段内并行修改不同文件
- **[Story]**: 所属用户故事（US1、US2）

## Phase 1: 常驻路径输入框实现与单测同步（US1 / US2）

**Goal**: 实现顶部路径栏常驻展示 `Input`、保留原有两态样式、支持文本选中复制并按合适时机重置值；同步更新 `tests/client-sidebar-file-ops.test.ts`。

**Independent Test**: 运行 `pnpm vitest run tests/client-sidebar-file-ops.test.ts`，新增与既有路径栏测试全部通过。

- [X] T001 [US1] [US2] 重构 `src/client/sidebar-file-tools/path-bar-edit.tsx`：更新 `PATH_BAR_CSS` 为未聚焦透明边框与悬停高亮、聚焦主色边框及原标签隐藏规则；导出并更新 `PathBarEditor`（移除挂载聚焦与末尾光标设置，支持 `Enter`、`Escape`、`blur`、`focus` 偏离与 `currentPath` 变化重置）；将 `installPathBarEdit` 改为收敛在 `[data-rightbar-col]` 的观察器常驻同步挂载并支持完整清理
- [X] T002 [US1] [US2] 在 `tests/client-sidebar-file-ops.test.ts` 补充并更新测试：覆盖 `PATH_BAR_CSS` 两态样式与隐藏规则、`installPathBarEdit` 自动同步挂载/路径更新/卸载清理与观察器作用域约束、以及 `PathBarEditor` 选区保留和各时机值重置行为
- [X] T003 [US1] [US2] 运行 `pnpm format && pnpm check`，确认类型检查、lint 与全部代码单元测试通过

**Checkpoint**: 核心功能修复与单测通过；本阶段形成 1 个实施 commit。

---

## Phase 2: 文档同步与全量构建校验（Polish）

**Goal**: 同步更新 `docs/how-it-works.md` 与 `CHANGELOG.md`，并完成 `pnpm format && pnpm run full-check` 全量校验。

**Independent Test**: `pnpm format && pnpm run full-check` 退出码 `0`。

- [X] T004 [P] 更新 `docs/how-it-works.md` 中「文件能力增强」的路径栏交互描述
- [X] T005 [P] 在 `CHANGELOG.md` 补充本次路径栏选中复制修复条目
- [X] T006 运行 `pnpm format && pnpm run full-check`，确认构建与打包测试全部通过

**Checkpoint**: 文档与变更记录同步完成且全量门禁通过；本阶段形成 1 个实施 commit。

---

## Dependencies & Execution Order

- Phase 1：`T001` → `T002` → `T003`。
- Phase 2：`T004`、`T005` 可并行，随后执行 `T006`。

## Implementation Strategy

1. Phase 1 完成 `path-bar-edit.tsx` 重构与 `tests/client-sidebar-file-ops.test.ts` 测试覆盖，通过 `pnpm check` 后提交。
2. Phase 2 同步文档与 `CHANGELOG.md`，通过 `pnpm run full-check` 后提交。
