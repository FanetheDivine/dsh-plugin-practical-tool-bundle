# Tasks: 合并功能行并调整行顺序

**Input**: Design documents from `specs/111-merge-feature-rows/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [quickstart.md](./quickstart.md)

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无前置依赖）
- **[Story]**: 对应用户故事（`US1`、`US2`、`US3`）
- 每条任务包含确切仓库文件路径

## Phase 1: Foundational（共享行标识、状态推导与前端调度基础）

**Purpose**: 统一 5 行标识、子开关状态读取与前端按需分包即时刷新链路，为各用户故事提供公共基础。

- [X] T001 [P] 更新 `tests/row-status.test.ts` 与 `tests/status-route.test.ts`，覆盖 `data-model.md` 中 `RowStatus` 全部 11 项字段、`fiber.effectiveConfig` / `options.config` 子开关读取、整行禁用与 `loader` 缺失返回 `null`
- [X] T002 [P] 更新 `tests/client-status.test.ts`，覆盖新 `ChunkKey`（`experienceOptimization`、`widgets`、`disableTransitions`、`keepTerminalMounted`）独立装卸与 `ROW_STATUS_REFRESH_EVENT` 即时刷新
- [X] T003 更新 `src/rows.ts` 与 `src/sidebar-file-tools/index.ts`，将 `ROW_IDS` 收敛为根行加 5 个功能行（`officialFeatures`、`agentOptimization`、`experienceOptimization`、`widgets`），定义 11 项 `RowName` 状态键并移除对旧 `ROW_IDS.sidebarFileTools` 的依赖
- [X] T004 更新 `src/row-status.ts`，按 `data-model.md` 的 `RowStatus` 规则从 `loader.entries()` 读取行激活状态及 `entry.fiber.effectiveConfig` / `entry.options.config` 中的 `Volatile` 或布尔子开关值
- [X] T005 更新 `src/client/status.ts` 与 `src/client/agent-optimization.tsx`，接入 `ROW_STATUS_REFRESH_EVENT` 即时刷新（各新行按需分包随对应 Story 阶段挂载）
- [X] T006 更新 `src/client/locales.ts`，新增「体验优化」与「小工具」配置面板中英文键集并保持 `zh`/`en` 一致

**Checkpoint**: 共享状态链路与前端调度基础完成，各用户故事可独立实现。

---

## Phase 2: User Story 1 - 「体验优化」合并行与独立开关控制 (Priority: P1) 🎯 MVP

**Goal**: 实现「体验优化」合并行 `experience-optimization`，支持 5 个独立热更新开关与 DSH 原生配置面板，并拆分动画样式与终端保持连接两个独立前端挂载器。

**Independent Test**: 运行 `tests/experience-optimization.test.ts`、`tests/client-experience-optimization.test.ts` 与 `tests/client-perf-optimization.test.ts` 验证 5 个开关的配置解析、子插件热切换、草稿差异写入与前端拆分逻辑。

### Tests for User Story 1

- [X] T007 [P] [US1] 新增 `tests/experience-optimization.test.ts`，测试 `resolveExperienceOptimizationConfig` 与 `apply` 的 5 项 `ExperienceOptimizationConfig` 开关默认值、`Volatile` 解包、单开关热切换、其余子插件不受影响与整行 dispose
- [X] T008 [P] [US1] 新增 `tests/client-experience-optimization.test.ts`，测试 `experienceOptimizationDraftFromConfig` 与 `experienceOptimizationConfigOps` 的缺省补齐、差异 `set` 操作与无变更空列表边界

### Implementation for User Story 1

- [X] T009 [P] [US1] 创建 `src/experience-optimization/index.ts` 与 `src/experience-optimization.ts`，依据 `data-model.md` 实现 `ExperienceOptimizationConfig`（`ExperienceOptimizationConfig.sidebarFileTools`、`ExperienceOptimizationConfig.keepTerminalMounted`、`ExperienceOptimizationConfig.disableTransitions`、`ExperienceOptimizationConfig.claudeSkills`、`ExperienceOptimizationConfig.reasoningReset`）的 `Config` volatile schema、规范化函数与子插件热装卸
- [X] T010 [P] [US1] 更新 `src/client/perf-optimization.ts`，拆分并导出 `installDisableTransitions` 与 `installKeepTerminalMounted` 两个独立挂载器，各自管理 `<style id="dsh-perf-optimization-style">` 与 `retainTerminalTabs` 生命周期
- [X] T011 [P] [US1] 创建 `src/client/experience-optimization.tsx`，在 `plugins.row.config` 槽位注册 `${PLUGIN_NAME}#experience-optimization` 配置面板，使用 DSH 原生 `Switch`、`Button` 与 `props.form` 编辑 5 个开关，保存成功后触发 `ROW_STATUS_REFRESH_EVENT`

**Checkpoint**: 「体验优化」后端热切换、前端配置面板与拆分后的两项性能挂载器均可独立运行并通过单测。

---

## Phase 3: User Story 2 - 「小工具」合并行与按钮开关控制 (Priority: P1)

**Goal**: 实现「小工具」合并行 `widgets`，支持重启按钮与清理会话 2 个独立热更新开关与 DSH 原生配置面板。

**Independent Test**: 运行 `tests/widgets.test.ts` 与 `tests/client-widgets.test.ts` 验证 2 个开关的配置解析、路由子插件热切换与配置面板草稿差异写入。

### Tests for User Story 2

- [X] T012 [P] [US2] 新增 `tests/widgets.test.ts`，测试 `resolveWidgetsConfig` 与 `apply` 的 2 项 `WidgetsConfig` 开关默认值、`Volatile` 解包、单按钮热切换与整行 dispose
- [X] T013 [P] [US2] 新增 `tests/client-widgets.test.ts`，测试 `widgetsDraftFromConfig` 与 `widgetsConfigOps` 的缺省补齐、差异 `set` 操作与无变更空列表边界

### Implementation for User Story 2

- [X] T014 [P] [US2] 创建 `src/widgets/index.ts` 与 `src/widgets.ts`，依据 `data-model.md` 实现 `WidgetsConfig`（`WidgetsConfig.restart`、`WidgetsConfig.sweeper`）的 `Config` volatile schema、规范化函数与重启/清理子插件热装卸
- [X] T015 [P] [US2] 创建 `src/client/widgets.tsx`，在 `plugins.row.config` 槽位注册 `${PLUGIN_NAME}#widgets` 配置面板，使用 DSH 原生 `Switch`、`Button` 与 `props.form` 编辑 2 个开关，保存成功后触发 `ROW_STATUS_REFRESH_EVENT`

**Checkpoint**: 「小工具」后端路由热切换与前端配置面板均可独立运行并通过单测。

---

## Phase 4: User Story 3 - 统一 5 个功能行与展示顺序 (Priority: P1)

**Goal**: 收敛插件清单为 5 个功能行并按「简洁模式 → Agent 优化 → 体验优化 → 小工具 → 官方插件配置」排序，补齐新行元数据与独立图标，清理原有 6 个独立行。

**Independent Test**: 运行 `pnpm format && pnpm run full-check` 验证构建产物、类型声明、导出映射与发布 tarball 一致性。

### Implementation for User Story 3

- [X] T016 [P] [US3] 新增 `rows/experience-optimization/locale/zh.json`、`rows/experience-optimization/locale/en.json` 与 `rows/experience-optimization/icon.svg`（36×36 SVG、英文 `<title>`、与其余行互不重复）
- [X] T017 [P] [US3] 新增 `rows/widgets/locale/zh.json`、`rows/widgets/locale/en.json` 与 `rows/widgets/icon.svg`（36×36 SVG、英文 `<title>`、与其余行互不重复）
- [X] T018 [US3] 更新 `cordis.patch.yml`，在根行之后按顺序声明 `preset-lite`、`agent-optimization`、`experience-optimization`、`widgets`、`official-features` 共 5 个功能行及默认配置
- [X] T019 [US3] 更新 `package.json` 的 `exports` 与 `tsdown.config.ts` 的 `HOST_ENTRIES` 与 `CLIENT_CHUNKS`，新增 `experience-optimization`、`widgets` 与对应浏览器配置分包，移除 6 个旧独立行导出与入口
- [X] T020 [US3] 删除原有 6 个独立行目录 `rows/sidebar-file-tools/`、`rows/perf-optimization/`、`rows/claude-skills/`、`rows/reasoning-reset/`、`rows/restart/`、`rows/sweeper/` 与冗余空壳入口 `src/perf-optimization/index.ts`

**Checkpoint**: 5 行声明、元数据、图标、导出与构建产物全部收敛一致，并通过 `full-check` 构建与打包回归。

---

## Phase 5: Polish、文档同步、测试审查与隔离实机验证

**Purpose**: 同步用户与技术文档、更新实机测试脚本、审查测试合规性、运行全量门禁并完成隔离真实 DSH 宿主实机验证与配置页截图。

- [X] T021 [P] 更新 `README.md` 与 `AGENTS.md`，同步合并后的 5 个功能行结构与顺序
- [X] T022 [P] 更新 `docs/how-it-works.md` 与 `docs/development.md`，同步包结构表、合并行机制、状态路由字段、前端分包数与测试清单
- [X] T023 [P] 更新 `.dsh/skills/real-device-test/scripts/run-test.mjs`、`.dsh/skills/real-device-test/scripts/browser-test.mjs` 与 `.dsh/skills/real-device-test/references/cases.md`，对齐 5 个功能行装载校验、行展示顺序校验、独立图标校验、「体验优化」与「小工具」配置页热切换校验与三组配置页截图保存
- [X] T024 审查本次新增与修改的全部测试文件与实机脚本是否符合宪章原则 II 与原则 VII，并运行 `pnpm format && pnpm run full-check` 确认退出码为 `0`
- [X] T025 按 `.dsh/skills/real-device-test/SKILL.md` 执行隔离真实 DSH 宿主全量实机测试（`run-test.mjs` + `browser-test.mjs`），用 `read_image` 核验 Plugins 页展开列表与「体验优化」「小工具」新行配置页截图质量，完成后清理隔离 GUI 进程
- [X] T026 [I-001] 更新 `rows/experience-optimization/locale/{zh,en}.json` 与 `rows/widgets/locale/{zh,en}.json` 描述文案并通过 `pnpm format && pnpm run full-check`
- [X] T027 [I-002] 精简 `README.md` 中「体验优化」与「小工具」两节条目，仅保留冒号前的概述并通过 `pnpm format && pnpm run full-check`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Foundational)**: 无前置依赖，完成后解锁 Phase 2、Phase 3、Phase 4。
- **Phase 2 (US1)** 与 **Phase 3 (US2)**: 依赖 Phase 1，彼此无文件冲突，可顺序或并行实施。
- **Phase 4 (US3)**: 依赖 Phase 2 与 Phase 3 的新入口文件就绪，统一收敛清单、导出、图标与旧行清理。
- **Phase 5 (Polish & Real-Device)**: 依赖 Phase 4 构建通过，执行文档同步、实机脚本更新、质量门禁与隔离实机测试。

### Parallel Opportunities

- Phase 1 内 `T001` 与 `T002` 可并行。
- Phase 2 内 `T007` 与 `T008` 可并行，`T009`、`T010`、`T011` 可并行。
- Phase 3 内 `T012` 与 `T013` 可并行，`T014` 与 `T015` 可并行。
- Phase 4 内 `T016` 与 `T017` 可并行。
- Phase 5 内 `T021`、`T022`、`T023` 可并行。

### Implementation Strategy

- 每个 Phase 完成后运行对应局部单测验证并提交一个 commit（包含 `tasks.md` 对应任务 `[X]` 勾选）。
- Phase 4 完成后即形成完整可构建的 5 行插件包，Phase 5 执行最终文档对齐、`full-check` 与隔离真实 DSH 实机测试并留存截图给用户验收。
