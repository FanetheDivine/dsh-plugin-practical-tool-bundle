# Tasks: 重命名 Agent 优化功能行

**Input**: Design documents from `/specs/078-agent-row-rename/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

## Phase 1: User Story 1 - 行标题改为「Agent优化」 (Priority: P1)

**Goal**: 该行中文标题显示「Agent优化」，英文标题显示 `Agent optimizations`。

**Independent Test**: 运行 `pnpm vitest run tests/metadata.test.ts` 前先同步测试期望；读取行元数据确认标题。

- [ ] T001 [US1] 把 `rows/agent-tools/locale/zh.json` 的 `meta.title` 改为「Agent优化」，`rows/agent-tools/locale/en.json` 的 `meta.title` 改为 `Agent optimizations`，`rows/agent-tools/icon.svg` 的 `<title>` 改为 `Agent optimizations`
- [ ] T002 [US1] 更新 `README.md` 中该功能章节标题为「Agent优化」

**Checkpoint**: 行元数据与用户文档标题就绪。

---

## Phase 2: User Story 2 - 行标识统一改为 `agent-optimization` (Priority: P2)

**Goal**: 配置清单、包导出、构建产物、源码模块、路由、状态键、前端字典、测试与文档全部使用新标识。

**Independent Test**: 全仓库搜索旧标识无残留，`pnpm format && pnpm check` 通过。

- [ ] T003 [US2] 重命名目录与文件：`rows/agent-tools/` → `rows/agent-optimization/`、`src/agent-tools.ts` → `src/agent-optimization.ts`、`src/agent-tools/` → `src/agent-optimization/`、`src/client/agent-tools.tsx` → `src/client/agent-optimization.tsx`、`tests/agent-tools.test.ts` → `tests/agent-optimization.test.ts`、`tests/agent-tools-probe.test.ts` → `tests/agent-optimization-probe.test.ts`、`tests/client-agent-tools.test.ts` → `tests/client-agent-optimization.test.ts`
- [ ] T004 [US2] 更新 `package.json` 导出子路径、`cordis.patch.yml` 行 id/name/注释、`tsdown.config.ts` 宿主入口与客户端分包名为 `agent-optimization`
- [ ] T005 [US2] 更新 `src/rows.ts` 的 `AGENT_OPTIMIZATION_PROBE_PATH`、`ROW_IDS.agentOptimization`、`RowName` 与 `ROW_NAME_TO_ID`，同步 `src/row-status.ts`、`src/index.ts`、`src/client/status.ts`
- [ ] T006 [US2] 更新 `src/agent-optimization/`、`src/agent-optimization.ts`、`src/client/agent-optimization.tsx`、`src/client/locales.ts`（键前缀 `agentOptimization.*`）、`src/tool-change-coordinator.ts` 与能力模块中的符号与标识为 `AgentOptimization` / `agentOptimization`
- [ ] T007 [US2] 同步更新 `tests/` 下相关测试与 `tests/support/dist-freshness.ts` 的文件名、导入、状态键、路由与断言
- [ ] T008 [US2] 更新 `docs/how-it-works.md`、`docs/development.md`、`docs/known-risks.md`、`docs/i18n.md` 与 `.dsh/skills/real-device-test/` 中的行标识、标题与路由

**Checkpoint**: 新旧标识替换完成，历史 `specs/` 与 `changelogs/` 保持原样。

---

## Phase 3: 验证与收尾

**Purpose**: 确认旧标识无残留并通过全量质量门禁。

- [ ] T009 全仓库搜索 `agent-tools`、`agentTools`、`AgentTools`、`优化Agent工具`，确认除 `specs/` 与 `changelogs/` 外无残留
- [ ] T010 运行 `pnpm format && pnpm check` 并修复失败项

---

## Dependencies & Execution Order

- Phase 1 可独立完成与验证。
- Phase 2 的 T003 先完成文件重命名，T004–T008 可并行替换各类引用。
- Phase 3 依赖前两阶段完成。

## Implementation Strategy

先完成标题修改并提交，再执行全量标识重命名并提交，最后运行质量门禁并提交。
