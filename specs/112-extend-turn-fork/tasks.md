# Tasks: 拓展「体验优化」中的 Turn Fork 能力

**Input**: Design documents from `specs/112-extend-turn-fork/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [quickstart.md](./quickstart.md)

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无前置依赖）
- **[Story]**: 对应用户故事（`US1`、`US2`）
- 每条任务包含确切仓库文件路径

## Phase 1: Foundational（开关字段、状态路由与字典基础）

**Purpose**: 在 `experience-optimization` 后端配置与根行状态路由中接入第 6 个开关 `extendTurnFork`，并补齐中英字典，为前后两端能力提供统一事实源。

### Tests for Foundational

- [ ] T001 [P] 更新 `tests/experience-optimization.test.ts`，覆盖 `data-model.md` 中 `ExperienceOptimizationConfig.extendTurnFork` 的默认 `true` 解析、缺失/非布尔值回落、`Volatile` 解包及热更新不中断其余子插件
- [ ] T002 [P] 更新 `tests/row-status.test.ts` 与 `tests/status-route.test.ts`，覆盖 `data-model.md` 中 `RowStatus.extendTurnFork` 在激活/关闭/整行停用/`loader` 缺失时的返回值与完整 12 项状态键集

### Implementation for Foundational

- [ ] T003 [P] 更新 `src/rows.ts`，在 `RowName` 联合类型中新增 `'extendTurnFork'`
- [ ] T004 [P] 更新 `src/experience-optimization/index.ts`，依据 `data-model.md` 为 `Config`、`ExperienceOptimizationConfig` 与 `resolveExperienceOptimizationConfig` 新增 `ExperienceOptimizationConfig.extendTurnFork`（默认 `true`、`.volatile()`）
- [ ] T005 更新 `src/row-status.ts`，依据 `data-model.md` 在 `readRowStatus` 中补充 `RowStatus.extendTurnFork` 读取（`loader` 缺失返回 `null`，行激活时解包 `effectiveConfig`/`options.config` 默认 `true`）
- [ ] T006 [P] 更新 `src/client/locales.ts`，新增 `experienceOptimization.extendTurnFork.label` 与 `experienceOptimization.extendTurnFork.hint` 中英文文案，并同步更新 `experienceOptimization.summary`

**Checkpoint**: 后端配置解析、状态路由与双语字典准备就绪，可推进 US1 与 US2。

---

## Phase 2: User Story 1 - 让所有已有的 Turn Fork 按钮均正常可用 (Priority: P1) 🎯 MVP

**Goal**: 实现前端分包 `src/client/extend-turn-fork.tsx`（构建产物 `client.extend-turn-fork.js`），包装 `conversation.chat.node` 槽位 `key: 'turn-tail'` 条目，在严格沿用 DSH 原有 Fork 位置且不增删入口的前提下，使全部已渲染 Fork 按钮可用并兼容冷读 `interrupted` 边界截断。

**Independent Test**: 运行 `tests/extend-turn-fork.test.ts` 验证节点变换、快照包装、冷读 `interrupted` 回退序列解析、回退重试流程及卸载还原幂等性。

### Tests for User Story 1

- [ ] T007 [P] [US1] 新增 `tests/extend-turn-fork.test.ts`，覆盖 `patchTurnTailNode`（`TurnTailNodeLike.data.branchUnavailable` 置 `false` 与幂等引用）、`wrapChatSnapshotForTurnTail`（`nodes.get()` 仅将 `anchorSeq` 置为 `-Infinity` 且保留 `timeline`/`blocks` 与缓存身份）、`resolveInterruptedFallbackSeq`（跳过合成 `turn/end`、`step/end` 与 `interrupted-tool-result-*`）、`executeTurnFork`（常规直接透传 `forkAt`、`interrupted` 优先原 `seq` 成功不回退、失败时按回退 `seq` 重试并打开子会话）与 `installTurnTailPatch`（缺失/延迟声明槽位、卸载精确还原原 `component` 并触发刷新）

### Implementation for User Story 1

- [ ] T008 [US1] 新增 `src/client/extend-turn-fork.tsx`，依据 `data-model.md` 实现 `patchTurnTailNode`、`wrapChatSnapshotForTurnTail`、`resolveInterruptedFallbackSeq`、`executeTurnFork`、`installTurnTailPatch` 与入口 `installExtendTurnFork(ctx)`
- [ ] T009 [US1] 更新 `tsdown.config.ts`，在 `CLIENT_CHUNKS` 中新增 `{ fileName: 'client.extend-turn-fork.js', entry: 'src/client/extend-turn-fork.tsx' }`

**Checkpoint**: `client.extend-turn-fork.js` 源码与构建分包配置完成，核心纯函数与槽位包装单测全部通过。

---

## Phase 3: User Story 2 - 「体验优化」独立开关控制与热装卸 (Priority: P1)

**Goal**: 在「体验优化」配置面板暴露第 6 个开关并接入 `startRowWatch` 按需分包调度，实现保存后即时装卸 `client.extend-turn-fork.js` 并在关闭时还原宿主原生禁用状态。

**Independent Test**: 运行 `tests/client-experience-optimization.test.ts` 与 `tests/client-status.test.ts` 验证 6 开关草稿/差异写入及 `extendTurnFork` 分包按状态热装卸。

### Tests for User Story 2

- [ ] T010 [P] [US2] 更新 `tests/client-experience-optimization.test.ts`，覆盖 `ExperienceOptimizationConfig.extendTurnFork` 的默认草稿补齐与差异 `set` 操作
- [ ] T011 [P] [US2] 更新 `tests/client-status.test.ts`，覆盖 `extendTurnFork` 从 `true`→`false`→`true` 时的 `client.extend-turn-fork.js` 挂载、卸载与恢复调度

### Implementation for User Story 2

- [ ] T012 [P] [US2] 更新 `src/client/experience-optimization.tsx`，在 `SWITCH_FIELDS`、`DEFAULT_EXPERIENCE_OPTIMIZATION_DRAFT`、`experienceOptimizationDraftFromConfig` 与 `experienceOptimizationConfigOps` 中加入 `extendTurnFork`
- [ ] T013 [P] [US2] 更新 `src/client/status.ts`，在 `ChunkKey` 与 `CHUNKS` 中新增 `extendTurnFork` 调度条目以按需加载与卸载 `client.extend-turn-fork.js`

**Checkpoint**: 开关配置面板、状态轮询与 `client.extend-turn-fork.js` 热装卸链路全通，全部源码单测通过。

---

## Phase 4: Polish, Docs & Real-Device Verification

**Purpose**: 同步文档与隔离实机测试脚本，执行全量门禁与四重隔离实机端到端验证。

- [ ] T014 [P] 更新 `README.md` 与 `docs/how-it-works.md`，补充「体验优化」新增的第 6 项能力与分包数量说明
- [ ] T015 [P] 更新 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 与 `.dsh/skills/real-device-test/references/cases.md`，更新状态路由 12 项键集与 E4 开关数（6 个），并新增 E7 用例验证非正常结束 Turn 尾部 Fork 按钮启用、点击创建打开子会话、位置不增删与关闭开关后恢复原生禁用态
- [ ] T016 运行 `pnpm format && pnpm run full-check` 验证格式化、类型检查、lint、纯 Node 单测、构建与产物打包测试全部以退出码 `0` 通过
- [ ] T017 按 `quickstart.md` 执行完整四重隔离真实 DSH 宿主实机测试（`setup-env.sh` → `run-test.mjs` → `gui-up.sh` → `browser-test.mjs` → `gui-down.sh --clean`），确认所有后端与浏览器用例（含 A3、E4、E7、C4 零报错）全部通过

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Foundational)**: 无前置依赖，阻塞 Phase 2 与 Phase 3。
- **Phase 2 (US1)**: 依赖 Phase 1（使用 `locales.ts`、`rows.ts` 类型约束）；与 Phase 3 可并行推进。
- **Phase 3 (US2)**: 依赖 Phase 1，且 `src/client/status.ts` 在类型上引用 `src/client/extend-turn-fork.tsx`（Vitest 回退路径），建议在 T008 后完成 T013（T010、T011、T012 可与 Phase 2 并行）。
- **Phase 4 (Polish)**: 依赖 Phase 2 与 Phase 3 全部完成。

### Parallel Opportunities

- Phase 1 内 T001、T002 可并行；T003、T004、T006 可并行。
- Phase 2 的 T007 与 Phase 3 的 T010、T011、T012 可并行。
- Phase 4 的 T014 与 T015 可并行，随后串行执行 T016 与 T017。

## Implementation Strategy

### MVP First (User Story 1)

1. 完成 Phase 1（Foundational）：扩展配置、状态键与中英字典。
2. 完成 Phase 2（US1）：实现 `src/client/extend-turn-fork.tsx` 与单测，使全部已渲染 Fork 按钮可用并兼容 `interrupted` 截断。
3. 完成 Phase 3（US2）：接入「体验优化」面板开关与 `status.ts` 热装卸。
4. 完成 Phase 4：同步文档与实机脚本，通过 `full-check` 与四重隔离实机测试。
