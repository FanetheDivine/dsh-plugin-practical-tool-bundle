---
description: "按 README 调整功能行顺序任务清单"
---

# Tasks: 按 README 调整功能行顺序

**Input**: Design documents from `/specs/077-reorder-row-descriptions/`
**Prerequisites**: plan.md, spec.md, research.md, quickstart.md

## Phase 1: User Story 1 - 调整功能行顺序并同步断言与构建 (Priority: P1)

**Goal**: 让 `cordis.patch.yml` 功能行顺序与 `README.md` 一致，通过全部测试并热更新到实机 GUI。

**Independent Test**: `pnpm format && pnpm run full-check` 退出码 `0` 且实机 Plugins 页展示顺序与 `README.md` 一致。

- [X] T001 [US1] 在 `cordis.patch.yml` 将 `agent-tools` 条目移至 `official-features` 之后、`sidebar-file-tools` 之前，保留其余行顺序、配置与 `README.md` 修改不变
- [X] T002 [US1] 更新 `tests/metadata.test.ts` 的 `rows.map((row) => row['id'])` 期望顺序断言以匹配新顺序
- [X] T003 [US1] 运行 `pnpm format && pnpm run full-check` 完成格式化、类型检查、单测、构建与产物测试，并核对运行中实机 GUI 正常响应

---

## Phase 2: 适配用户精简后的 README 测试断言（I-001）

- [X] T004 [US1] （I-001）更新 `tests/client-selection-info.test.ts`：不再要求 `README.md` 包含已精简的选区字面句，保留 `rows/sidebar-file-tools/locale/{zh,en}.json` 行元数据校验，并重跑 `pnpm format && pnpm run full-check`

## Dependencies & Execution Order

- T001 与 T002 完成后执行 T003。
