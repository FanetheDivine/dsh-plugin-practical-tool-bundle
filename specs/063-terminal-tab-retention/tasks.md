# Tasks: 终端标签页保持挂载与快速切换

**Input**: Design documents from `specs/063-terminal-tab-retention/`
**Prerequisites**: `plan.md` (Approved), `spec.md` (Approved), `research.md`, `data-model.md`, `quickstart.md`

## Phase 1: User Story 1 - 切换标签页不再重新连接终端 (Priority: P1)

**Goal**: 在「性能优化」前端分包中为宿主 `terminal` 标签页定义写入 `keepMounted: true`，并订阅后续注册与热重载补写，使切换标签页、折叠、切换会话、浮动与全屏时终端保持挂载与连接。

**Independent Test**: 运行 `tests/client-perf-optimization.test.ts` 验证安装后 `terminal` 定义 `keepMounted` 为 `true`、晚注册补写、冻结定义与注册表接口缺失安全跳过并记录警告，且原有样式注入与清理测试保持通过。

- [X] T001 [US1] 在 `src/client/perf-optimization.ts` 中新增终端标签页保留安装逻辑：通过 `ctx.inject(['sidebarRightTabs' as never], ...)` 获取宿主注册表，校验 `get`/`subscribe`，为 `terminal` 定义写入可配置的 `keepMounted: true`，订阅注册变化补写，接口缺失、定义冻结或写入失败时跳过并记录警告，并在 `ctx.effect` 清理时取消订阅与恢复原属性描述符
- [X] T002 [US1] 更新 `tests/client-perf-optimization.test.ts`：覆盖启用后写入 `keepMounted: true`、终端类型晚注册补写、接口缺失/冻结/不可写跳过并告警，保留现有样式注入与清理断言

---

## Phase 2: User Story 2 - 停用优化后恢复宿主默认行为 (Priority: P2)

**Goal**: 停用「性能优化」行或卸载插件时恢复 `terminal` 定义原状，重新启用后再次生效；宿主已自行设置 `keepMounted: true` 时保持原值并在停用时原样保留。

**Independent Test**: 运行 `tests/client-perf-optimization.test.ts` 验证安装后卸载恢复原属性（含原先不存在与原先为 `false` 两种场景）、宿主已为 `true` 时不修改且卸载后仍为 `true`、重新安装可再次生效。

- [X] T003 [US2] 在 `tests/client-perf-optimization.test.ts` 新增停用恢复、宿主已启用保持原值、重新启用生效与订阅清理断言，验证清理后注册表不再被补写

---

## Phase 3: Polish & 质量门禁与文档同步

**Goal**: 同步用户文档、行元数据与技术文档，通过全套检查并在隔离真实宿主验证。

**Independent Test**: 执行 `pnpm format && pnpm check` 与 `pnpm build` 全部通过，并在隔离 DSH Web 实例验证切换终端标签页不重连与停用回退。

- [ ] T004 [P] 同步更新 `README.md`、`rows/perf-optimization/locale/zh.json`、`rows/perf-optimization/locale/en.json`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与 `CHANGELOG.md`
- [ ] T005 运行 `pnpm format && pnpm check` 与 `pnpm build`，修复全部静态检查、类型检查、单测与产物测试问题
- [ ] T006 按 `.dsh/skills/real-device-test` 在独立隔离 DSH Web 实例加载 worktree 产物，验证终端标签页切换不重连、停用与重新启用行为及控制台无报错并保留现场

## Dependencies & Execution Order

- Phase 1（US1）为 MVP，完成后终端标签页已保持挂载。
- Phase 2（US2）依赖 Phase 1 的清理逻辑，补充回退与边界验证。
- Phase 3（Polish）依赖 Phase 1~2 全部完成。

## Parallel Execution Examples

- 文档与元数据（T004）可与 Phase 2 测试独立推进，但提交在 Polish 阶段。
- 单元测试文件仅 `tests/client-perf-optimization.test.ts` 单文件修改，T002 与 T003 串行执行。

## Implementation Strategy

先完成 Phase 1 的核心保留逻辑与基础测试并提交，再完成 Phase 2 的回退边界测试并提交，最后同步文档、运行全量检查并做实机验证。
