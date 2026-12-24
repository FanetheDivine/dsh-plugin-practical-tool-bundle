---
description: "DSH 0.4.0-alpha.1 升级与实机验证实施任务清单"
---

# Tasks: 升级 DSH 宿主至 0.4.0-alpha.1 并完成全链路适配

**Input**: Design documents from `specs/100-upgrade-dsh-v04/`

**Prerequisites**: `plan.md`、`spec.md`、`research.md`、`quickstart.md`

**Organization**: 按用户故事（US1 → US2 → US3）分组组织，每个故事均可独立测试与交付；测试任务严格先于对应实现任务。

## Phase 1: Setup（依赖与白名单基线）

**Purpose**: 准备目标版本对齐的基础依赖清单与构建白名单规划

- [X] T001 核对 `@deepseek-ai/dsh@0.4.0-alpha.1` 的全部 `@deepseek-ai/*` 直接与传递依赖版本并更新 `package.json`
- [X] T002 更新 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 以匹配目标版本的 `@deepseek-ai/*` 包

---

## Phase 2: Foundational（依赖安装与 peer 校验）

**Purpose**: 安装对齐后的依赖并保证构建和锁文件无 peer 冲突（阻塞所有后续 Story）

**⚠️ CRITICAL**: 必须完成依赖安装与 `pnpm peers check` 后再展开代码适配与构建

- [X] T003 运行 `pnpm install` 刷新 `pnpm-lock.yaml` 并补充传递 `@deepseek-ai/*` 包至 `pnpm-workspace.yaml`
- [X] T004 运行 `pnpm peers check` 与 `pnpm test:code -- tests/dependency-versions.test.ts` 验证依赖锁定与 peer 兼容性

**Checkpoint**: 基础依赖与锁文件已对齐 `0.4.0-alpha.1`，可开始各 Story 的适配与测试。

---

## Phase 3: User Story 1 - 依赖对齐、构建打包与全量静态门禁通过 (Priority: P1) 🎯 MVP

**Goal**: 对齐 `tsdown.config.ts` 的 `PLATFORM_MODULES` 并确保全部源码构建、类型检查与产物打包测试通过

**Independent Test**: 运行 `pnpm test:code -- tests/dependency-versions.test.ts tests/dist-freshness.test.ts` 与 `pnpm run full-check`

### Tests for User Story 1

- [X] T005 [US1] 核对 `tests/dependency-versions.test.ts` 与 `tests/package-pack.test.ts` 对 `0.4.0-alpha.1` 依赖及导出白名单的覆盖

### Implementation for User Story 1

- [X] T006 [US1] 更新 `tsdown.config.ts` 的 `PLATFORM_MODULES` 为 `0.4.0-alpha.1` 平台冻结模块列表（移除 `dsh-client-web-react`、`dsh-client-ui-attachment`、`dsh-client-schema-form`，补充 `zod`、`@tanstack/react-virtual`、`@deepseek-ai/dsh-client-store`、`@deepseek-ai/dsh-client-ui-dockkit`）
- [X] T007 [US1] 运行 `pnpm typecheck` 检查全量源码在 `0.4.0-alpha.1` 类型定义下的编译结果并记录全部类型误差

**Checkpoint**: 依赖与前端外部模块白名单完成对齐，全量类型差异已收敛定位。

---

## Phase 4: User Story 2 - 后端插件核心功能适配 `0.4.0-alpha.1` 运行时契约 (Priority: P1)

**Goal**: 修复已确认的 5 处后端破坏性变更并补充对应纯函数边界单测

**Independent Test**: 运行 `pnpm test:code` 覆盖 `job-background-wait`、`change-workdir`、`reasoning-reset`、`compaction-config` 与 `lite-send-message` 纯函数边界

### Tests for User Story 2

> **NOTE: Write/update unit tests FIRST to cover the `0.4.0-alpha.1` contract boundaries before editing implementation**

- [ ] T008 [P] [US2] 在 `tests/agent-optimization.test.ts` 或 `tests/change-workdir.test.ts` 为 `resolveJobOutput` 与 `resolveShellTool` 增加 `tools.getRegistration()` 优先及 PTC `get()` 返回 `undefined` 的纯函数边界测试
- [ ] T009 [P] [US2] 在 `tests/agent-optimization.test.ts` 为 `declaresSdkTool` 增加 `0.4.0-alpha.1` `tools:sdk` 新格式（``Available `run_code` tool ...`` / `tools.<name>:`）与未声明边界测试
- [ ] T010 [P] [US2] 在 `tests/reasoning-reset.test.ts` 更新纯函数边界用例，覆盖 `agent/request-finish` 的 `reason.kind === 'error'`、`aborted`、成功完成（不误重试）与 `config.provider` 提取
- [ ] T011 [P] [US2] 在 `tests/compaction-config.test.ts` 增加写入 `retainRatio` 时必须同时包含 `retainTail: true` 且不包含已移除 `compactionRetries` 的边界用例
- [ ] T012 [P] [US2] 在 `tests/lite-preset.test.ts`（或新增 `tests/lite-send-message.test.ts`）为 `lite-send-message` 增加 `Agent` 对象入参、无 `exec.signal` 兜底传递 `AbortSignal` 及安全日志边界用例

### Implementation for User Story 2

- [ ] T013 [P] [US2] 更新 `src/job-background-wait/shadow.ts` 的 `resolveJobOutput` 优先使用 `tools.getRegistration('job_output', agent)`
- [ ] T014 [P] [US2] 更新 `src/change-workdir/shell-workdir.ts` 的 `resolveShellTool` 优先使用 `tools.getRegistration(toolName, agent)`
- [ ] T015 [P] [US2] 更新 `src/job-background-wait/index.ts` 的 `declaresSdkTool` 同时识别新版 `tools:sdk` 声明格式
- [ ] T016 [US2] 更新 `src/reasoning-reset/index.ts` 将事件监听从 `agent/request-error` 迁移至 `agent/request-finish` 并正确处理 `RequestFinishPayload` 与 `RequestFinishAction`
- [ ] T017 [US2] 更新 `src/compaction-config.ts`（及必要时的 `src/official-features/index.ts` / `src/client/compaction-config.tsx`）在配置 `retainRatio` 时写入 `retainTail: true` 并清理 `compactionRetries`
- [ ] T018 [US2] 更新 `src/lite-send-message/index.ts` 适配 `Agent` 对象类型与 `subagents.resolveName(caller, name, signal)` 必传 `AbortSignal`

**Checkpoint**: 全部后端适配通过纯函数单测与 `pnpm check`。

---

## Phase 5: User Story 3 - 前端界面、窄屏样式与宿主装载实机可用 (Priority: P1)

**Goal**: 重写 `assets/mobile.css` 适配 `AppFrame`，完成全量构建并在隔离 `@deepseek-ai/dsh@0.4.0-alpha.1` 上通过实机验证

**Independent Test**: 运行 `pnpm format && pnpm run full-check` 后执行 `.dsh/skills/real-device-test` 全套后端与浏览器实机测试

### Tests for User Story 3

- [ ] T019 [P] [US3] 检查 `tests/mobile.test.ts` 与 `tests/client-restart.test.ts`，补充或确认与 `assets/mobile.css` / 路由相关的纯函数边界测试
- [ ] T020 [US3] 核对 `.dsh/skills/real-device-test/scripts/` 与 `0.4.0-alpha.1` 宿主的隔离实机用例（若宿主文案或结构变化导致脚本选择器漂移，仅在 `real-device-test` 兼容范围内记录或同步）

### Implementation for User Story 3

- [ ] T021 [US3] 重写 `assets/mobile.css` 移除 `[data-mobile-nav=...]` 与旧 CSS Module 哈希类名，改为基于 `0.4.0-alpha.1` `AppFrame`（`[data-sidebar-drawer]`、`[data-sidebar-collapsed]`、`[data-sidebar-opener]`、`[data-composer-card]` 等稳定属性与类名片段）实现抽屉宽度 `328px` 与 `>= 44px` 触控放大
- [ ] T022 [US3] 运行 `pnpm format && pnpm run full-check` 验证构建与产物全通
- [ ] T023 [US3] 执行隔离实机测试阶段 1–2（`setup-env.sh` + `run-test.mjs`），验证 `@deepseek-ai/dsh@0.4.0-alpha.1` 隔离安装与后端装载（A1–A3）
- [ ] T024 [US3] 执行隔离实机测试阶段 3（`gui-up.sh` + `browser-test.mjs`），验证状态路由、探针、权限切换、配置面板、侧栏按钮、390px 窄屏样式、文件悬停 `@` 与原生右键引用及零控制台报错（A3–A4、B1–B8、C1–C8、E1–E3）
- [ ] T025 [US3] 执行隔离实机补充验证（验证 PTC 会话下的 `job_output`/`change_workdir`、压缩配置 `retainTail: true` 持久化及 `lite-send-message` / `reasoning-reset` 装载无报错），若发现新兼容缺陷按 `speckit-intake` 处理并在完成验证后执行 `gui-down.sh` 清理隔离临时目录

**Checkpoint**: 隔离 `0.4.0-alpha.1` 实机验证全部通过并完成清理。

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 文档同步、测试宪章复查与最终门禁交付

- [ ] T026 [P] 同步更新 `docs/known-risks.md`（宿主锁定版本 `0.4.0-alpha.1`、Node.js 版本、PTC/compression/mobile 等风险口径）与 `docs/how-it-works.md`（若涉及 `agent/request-finish` 或平台白名单口径）
- [ ] T027 [P] 根据变更内容评估并更新 `README.md`（若存在用户可见变化）与 `CHANGELOG.md`（按分支规则记录）
- [ ] T028 逐项复查全量单测与脚本是否符合 `.specify/constitution.md` 原则 II、V、VII，并运行最终 `pnpm format && pnpm run full-check` 与 `pnpm peers check`

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2**: 必须先锁定版本并完成 `pnpm install` + `pnpm peers check`。
- **Phase 3 (US1)** 与 **Phase 4 (US2)**、**Phase 5 (US3)** 依赖 Phase 2 完成；其中 US2 各子模块修复任务（T013–T018）与对应测试任务（T008–T012）可按模块并行。
- **Phase 5 实机测试 (T023–T025)** 依赖 T006、T013–T018、T021 与 T022（`full-check` 构建出新鲜 `dist/`）。
- **Phase 6 (T026–T028)** 在实机问题全部闭环后执行，最终门禁 `pnpm format && pnpm run full-check` 退出码须为 0。
