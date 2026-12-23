# Tasks: 升级 DSH 至 0.3.0-rc.5 并裁剪 bash/pwsh 的 description 参数

**Input**: Design documents from `specs/098-slim-shell-description/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `quickstart.md`

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件，无前置未完成依赖）
- **[Story]**: 对应 User Story（`US1`、`US2`、`US3`）
- 每条任务均注明精确仓库内文件路径

---

## Phase 1: User Story 1 - 升级全部 DSH 依赖对齐至 `0.3.0-rc.5` (Priority: P1) 🎯 MVP 基础

**Goal**: 将本插件全部 `@deepseek-ai/dsh-*` 与传递核心包对齐至 `@deepseek-ai/dsh@0.3.0-rc.5`，并通过依赖版本单测与 peer 检查。

**Independent Test**: 运行 `pnpm peers check` 与 `pnpm exec vitest run tests/dependency-versions.test.ts`，全部通过。

- [X] T001 [US1] 更新 `package.json`：将全部 `@deepseek-ai/dsh-*` 的 `devDependencies` 锁定为 `0.3.0-rc.5`、`peerDependencies` 更新为 `>=0.3.0-rc.5`，同步对齐 `@deepseek-ai/cordis`（`~4.2.1`）、`@deepseek-ai/cordis-plugin-loader`（`~1.2.1`）与 `@deepseek-ai/schemastery`（`~3.20.1`）
- [X] T002 [US1] 更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 清单至 `0.3.0-rc.5` 及新传递 `@deepseek-ai/*` 版本并移除旧版本残留
- [X] T003 [US1] 运行 `pnpm install` 刷新 `pnpm-lock.yaml`，核对锁文件新增/变更的 `@deepseek-ai/*` 条目并同步至 `pnpm-workspace.yaml`，验证 `pnpm peers check` 与 `tests/dependency-versions.test.ts` 全通

**Checkpoint**: DSH `0.3.0-rc.5` 依赖与锁文件对齐完成，peer 校验与依赖版本单测通过。

---

## Phase 2: Foundational - 共享可逆原地补丁基础模块

**Purpose**: 抽取供 `slim-tool-schema` 与 `change-workdir` 共同复用的单一 `WeakMap` 可逆原地补丁模块，避免双表状态漂移。

- [X] T004 在 `tests/slim-tool-schema.test.ts` 新增共享可逆原地补丁边界单测：覆盖首次补丁、外部覆写捕获（模拟 `decorateBashTool`）、`build` 返回 `undefined`、完整恢复 `description`/`parameters`/`execute`/`presentCall`/`presentResult` 与重复恢复
- [X] T005 新建 `src/slim-tool-schema/in-place.ts`，实现基于单一 `WeakMap` 的 `applyInPlaceToolPatch` 与 `restoreInPlaceTool`，记录并无损恢复 `description`、`parameters`、`execute`、`presentCall` 与 `presentResult`

**Checkpoint**: 共享原地补丁模块就绪并通过单测。

---

## Phase 3: User Story 2 - 裁剪 `bash` 与 `pwsh` 的 `description` 参数及顶层描述引导句 (Priority: P1) 🎯 MVP 核心

**Goal**: 在 `src/slim-tool-schema/transform.ts` 移除 `bash`/`pwsh` 的 `description` 参数与顶层 `Provide \`description\` before \`command\` in the arguments.` 引导句，并在回调入口剥离无效 `description` 入参。

**Independent Test**: 运行 `pnpm exec vitest run tests/slim-tool-schema.test.ts`，纯函数与边界测试全通。

### Tests for User Story 2

- [ ] T006 [US2] 在 `tests/slim-tool-schema.test.ts` 更新并新增函数边界测试：覆盖 `stripShellDescriptionGuidance`、`stripInvalidDescriptionArg`（非对象、缺键、有效非空字符串、空串、纯空白、非字符串）、`slimToolDefinition` 对 `bash`/`pwsh`（仅沙箱、仅 `description`、仅引导句、组合、无变更）与 `edit`/`write`/`read` 的隔离语义

### Implementation for User Story 2

- [ ] T007 [US2] 更新 `src/slim-tool-schema/transform.ts`：导出 `REMOVED_SHELL_DESCRIPTION_PARAMETERS`、`SLIM_SHELL_REMOVED_PARAMETERS`、`isSlimShellTarget`、`stripShellDescriptionGuidance`、`stripInvalidDescriptionArg`，并更新 `slimToolDefinition` 裁剪 `bash`/`pwsh` 的 `description` 参数、顶层引导句及包装 `execute`/`presentCall`/`presentResult`

**Checkpoint**: 纯变换层对 `bash`/`pwsh` 的 `description` 裁剪与无效入参防御独立可测且通过。

---

## Phase 4: User Story 3 - 与 `changeWorkdir`、`bashInsteadOfPwsh` 及热切换协同 (Priority: P2)

**Goal**: `slimToolSchema`、`changeWorkdir` 与 `bashInsteadOfPwsh` 在任意启停顺序与热切换下协同移除并无损恢复 `bash`/`pwsh` 的参数、描述与回调，同时跳过 PTC 会话。

**Independent Test**: 运行 `pnpm exec vitest run tests/slim-tool-schema.test.ts tests/change-workdir.test.ts tests/agent-optimization.test.ts`，全通。

### Tests for User Story 3

- [ ] T008 [P] [US3] 在 `tests/slim-tool-schema.test.ts` 新增生命周期协同测试：覆盖 `changeWorkdir` 关闭时对 `bashInsteadOfPwsh` 自有层 `bash` 的原地补丁、`onReleaseTool` 单项恢复、停用全量恢复与 PTC 自定义执行器跳过
- [ ] T009 [P] [US3] 在 `tests/change-workdir.test.ts` 扩展多能力组合测试：覆盖 `slimToolSchema` + `changeWorkdir` + `bashInsteadOfPwsh` 同时裁剪 `workdir`/`description`/沙箱参数与两条引导句、任意启停顺序精确恢复、以及同时传入 `workdir` 与无效 `description` 时的入参净化

### Implementation for User Story 3

- [ ] T010 [US3] 更新 `src/slim-tool-schema/index.ts`：接入 `src/slim-tool-schema/in-place.ts`，当 `agent.ctx.tools.register` 因自有层同名 `bash` 抛错时回退可逆原地补丁，并在重同步、`onReleaseTool`、`agent/disposed` 与卸载时恢复原地补丁
- [ ] T011 [US3] 更新 `src/change-workdir/shell-workdir.ts`：改为复用 `src/slim-tool-schema/in-place.ts`，并在 `buildShellShadowDefinition` 当 `stripSandbox` 为 `true` 时联动移除 `description` 参数与引导句并在 `execute`/`presentCall`/`presentResult` 叠加无效 `description` 剥离

**Checkpoint**: 全部后端逻辑与多能力协同单测通过。

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: 同步文案、技术文档、实机测试断言，完成质量门禁审查与 `@deepseek-ai/dsh@0.3.0-rc.5` 隔离实机验证。

- [ ] T012 [P] 更新 `src/client/locales.ts` 中 `agentOptimization.slimToolSchema.hint` 的中英文描述以体现 `bash`/`pwsh` 的 `description` 参数裁剪
- [ ] T013 [P] 更新 `docs/how-it-works.md`「精简工具 Schema」小节与 `docs/known-risks.md` 宿主版本（`0.3.0-rc.5`）及契约说明
- [ ] T014 [P] 更新 `.dsh/skills/real-device-test/scripts/browser-test.mjs` 的 E2 断言，校验完全权限 `bash` 与受限模式 `pwsh` 的模型可见 Schema 不含 `description` 参数及顶层引导句
- [ ] T015 按宪章原则 II 与原则 VII 审查新增与修改测试及脚本合规性，运行 `pnpm format && pnpm run full-check` 确认退出码为 0
- [ ] T016 在四重隔离的 `@deepseek-ai/dsh@0.3.0-rc.5` 实机环境执行 `specs/098-slim-shell-description/quickstart.md` 全套后端与浏览器实机验证，确认全通后清理临时运行目录

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (US1)**: 无前置依赖，率先完成 `0.3.0-rc.5` 依赖安装与校验。
- **Phase 2 (Foundational)**: 依赖 Phase 1 完成 `node_modules` 就绪；完成后解除 Phase 4 阻塞。
- **Phase 3 (US2)**: 依赖 Phase 1；与 Phase 2 互不阻塞，按顺序推进便于每阶段独立提交。
- **Phase 4 (US3)**: 依赖 Phase 2（共享原地补丁）与 Phase 3（纯变换函数）。
- **Phase 5 (Polish)**: 依赖 Phase 1–4 全部完成；T012–T014 可并行，随后串行执行 T015（全量门禁）与 T016（`0.3.0-rc.5` 隔离实机）。

### Implementation Strategy

- 每完成一个 Phase 即勾选 `[X]` 并提交 1 个独立 commit，遵循 `AGENTS.md` 提交规则。
- Phase 1 + Phase 3 构成 MVP 核心；Phase 4 补齐全部多能力协同路径；Phase 5 完成文档、全量门禁与 `0.3.0-rc.5` 实机验证。
