---
description: "Tasks for merging agent tool rows, eliminating the tools/change storm, and updating README and docs"
---

# Tasks: 合并优化 Agent 工具行并消除工具变更事件风暴

**Input**: Design documents from `specs/069-tools-change-storm/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Organization**: 按用户故事划分阶段，每个阶段对应一个独立 commit 并可单独验证。

## Phase 1: Setup & Baseline

**Purpose**: 准备 worktree 依赖与测试基线。

- [X] T001 在 worktree 安装依赖并运行 `pnpm exec vitest run tests/slim-tool-schema.test.ts tests/job-background-wait.test.ts tests/bash-instead-of-pwsh.test.ts` 确认基线

---

## Phase 2: User Story 2 - 工具批量变更不再引发跨功能事件风暴 (Priority: P1)

**Goal**: 三个能力共用宿主级 `tools/change` 协调器，外部事件按微任务合批，自身影子写入与工具限制写入被共同忽略，同时保留各自防重入守卫与异步挂载回滚。

**Independent Test**: 运行 `tests/tool-change-coordinator.test.ts` 与共享宿主集成测试，确认多次同步事件只触发一次刷新、屏蔽区间内写入不触发刷新、多宿主隔离，同时启用三个能力时不再出现回环。

- [X] T002 [US2] 新增 `subscribeToolsChange` 与 `suppressToolsChange` 协调器，以宿主 `agents` 服务为键保存订阅集合、屏蔽深度、待刷新标记与微任务调度 in `src/tool-change-coordinator.ts`
- [X] T003 [US2] 将 `slim-tool-schema`、`job-background-wait` 与 `bash-instead-of-pwsh` 的 `tools/change` 订阅改用协调器，并将影子释放、注册、读取与 `restrict` 写入包裹在屏蔽区间内，保留各自 `syncing` 守卫 in `src/slim-tool-schema/index.ts`, `src/job-background-wait/shadow.ts`, `src/bash-instead-of-pwsh/index.ts`
- [X] T004 [US2] 新增协调器单测，覆盖合批、屏蔽、异常恢复屏蔽深度、订阅释放与多宿主隔离 in `tests/tool-change-coordinator.test.ts`
- [X] T005 [US2] 新增共享宿主集成测试并更新 slim 与 job 的 `tools/change` 热更新断言为微任务刷新，验证批量事件只同步一次、影子写入不引发额外同步且热更新后影子反映新底层定义 in `tests/slim-tool-schema.test.ts`, `tests/job-background-wait.test.ts`, `tests/agent-tools.test.ts`

**Checkpoint**: 事件风暴与自写入回环消除，三个能力的热更新行为保持正确。

---

## Phase 3: User Story 1 - 合并为「优化Agent工具」单一功能行 (Priority: P1) 🎯 MVP

**Goal**: 新增 `agent-tools` 行与三个配置选项及可选 `bashPath`，提供 Plugins 页配置面板，移除三个旧行的行声明、包导出、元数据与构建入口，并更新行状态、README 与文档元数据。

**Independent Test**: 运行 `tests/agent-tools.test.ts`, `tests/client-agent-tools.test.ts`, `tests/metadata.test.ts`, `tests/status-route.test.ts`, `tests/row-status.test.ts`, `tests/client-status.test.ts`, `tests/lite-preset.test.ts`, `tests/package-pack.test.ts`, `tests/client-bundle.test.ts`, `tests/dist-freshness.test.ts`，确认新行装配、配置默认值、面板渲染、导出与打包结构正确且旧三行不存在。

- [X] T006 [US1] 新增 `agent-tools` 行模块：使用 `@deepseek-ai/schemastery` 定义 `Config` schema，实现配置规范化与按选项调用三个能力入口并转发 `bashPath` in `src/agent-tools/index.ts`, `src/agent-tools.ts`
- [X] T007 [US1] 更新包清单、行声明与构建：移除三个旧子路径导出与入口，新增 `agent-tools` 导出与入口，添加 `schemastery` 依赖，替换 `cordis.patch.yml` 三行为单行默认配置，更新行 id 与行状态映射 in `package.json`, `cordis.patch.yml`, `tsdown.config.ts`, `src/rows.ts`, `src/row-status.ts`
- [X] T008 [US1] 新增新行元数据与图标，删除三个旧行元数据目录，并移除旧 `bash-instead-of-pwsh.ts` 入口桶 in `rows/agent-tools/`, `rows/bash-instead-of-pwsh/`, `rows/job-background-wait/`, `rows/slim-tool-schema/`, `src/bash-instead-of-pwsh.ts`
- [X] T009 [US1] 实现 Plugins 页配置面板与客户端分包：三开关与 `bashPath` 输入、加载/不可用/只读/保存状态、差异字段写入、中英文字典与行状态分包装卸 in `src/client/agent-tools.tsx`, `src/client/locales.ts`, `src/client/status.ts`
- [X] T010 [US1] 新增与更新测试：合并行配置与装配、配置面板与字典、元数据与打包清单、产物新鲜度、客户端分包与状态、简洁模式导出断言，更新实机测试行清单 in `tests/agent-tools.test.ts`, `tests/client-agent-tools.test.ts`, `tests/metadata.test.ts`, `tests/package-pack.test.ts`, `tests/dist-freshness.test.ts`, `tests/support/dist-freshness.ts`, `tests/client-bundle.test.ts`, `tests/client-status.test.ts`, `tests/status-route.test.ts`, `tests/row-status.test.ts`, `tests/lite-preset.test.ts`, `.dsh/skills/real-device-test/scripts/run-test.mjs`

**Checkpoint**: 插件只暴露「优化Agent工具」一行，三个选项与路径配置可持久化并热重载，旧三行入口与元数据全部移除。

---

## Phase 4: User Story 3 - 合批与屏蔽保持既有同步能力 (Priority: P2)

**Goal**: 补强 Agent 生命周期、沙箱模式切换、选项关闭释放与重新开启恢复的测试覆盖，确保协调机制不破坏立即生效语义。

**Independent Test**: 运行 `tests/agent-tools.test.ts`, `tests/bash-instead-of-pwsh.test.ts`, `tests/job-background-wait.test.ts`, `tests/slim-tool-schema.test.ts`，确认 `agent/created`、`agent/disposed`、沙箱模式切换、选项关闭与恢复、卸载清理全部保持原有语义。

- [X] T011 [US3] 扩展测试覆盖配置选项关闭与重新开启时的监听与影子释放恢复、`agent/created` 与 `tools/change` 交错、沙箱模式切换及卸载清理 in `tests/agent-tools.test.ts`, `tests/bash-instead-of-pwsh.test.ts`

**Checkpoint**: 合批与屏蔽下所有生命周期与切换行为无回归。

---

## Phase 5: User Story 4 - README 与机制文档同步 (Priority: P3)

**Goal**: README 合并三节为「优化Agent工具」无序列表，机制与风险文档同步合并行、三个选项、共享协调机制、分包数与文件地图。

**Independent Test**: 核对 `README.md`、`docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md` 与新行实现、元数据和导出清单一致，无旧三行独立描述。

- [X] T012 [P] [US4] 将 README 原三节合并为「优化Agent工具」一节并用无序列表列出三个选项 in `README.md`
- [X] T013 [P] [US4] 更新工作机制与风险文档：合并行结构、三个选项、共享协调器与宿主同步事件依赖、旧三行入口移除及客户端 23 个分包 in `docs/how-it-works.md`, `docs/known-risks.md`
- [X] T014 [P] [US4] 更新开发文档中的构建入口、测试清单、文件地图与分包数量 in `docs/development.md`

**Checkpoint**: 用户文档与技术文档和实现完全一致。

---

## Phase 6: Polish & Verification

**Purpose**: 格式化、全量检查与构建产物测试。

- [X] T015 补充功能分支变更日志条目 in `CHANGELOG.md`
- [X] T016 运行 `pnpm format && pnpm check && pnpm build` 并修复任何类型、lint、测试或产物问题

---


---

## Phase 7: User Story 5 - 运行时探针与压力动作 (Priority: P1)

**Goal**: 协调器记录有界性能探针与三个能力真实副作用计数，根行提供认证探针路由与受环境变量门控的压力动作，并补充单元测试。

**Independent Test**: 运行 `tests/tool-change-coordinator.test.ts`, `tests/agent-tools.test.ts`, `tests/agent-tools-probe.test.ts`, `tests/status-route.test.ts`，确认探针计数、屏蔽、耗时、副作用计数、路由门控、压力动作清理与结算正确。

- [X] T017 [US5] 在 `src/tool-change-coordinator.ts` 增加按宿主 `agents` 隔离的有界探针，记录事件、屏蔽、批次、监听调用、每能力同步耗时、错误与最近刷新时间，并导出快照读取、重置与能力副作用计数接口
- [X] T018 [US5] 在 `src/slim-tool-schema/index.ts`, `src/job-background-wait/shadow.ts`, `src/bash-instead-of-pwsh/index.ts` 为订阅传入能力标签并记录影子注册释放与 pwsh 替换挂载卸载装饰计数
- [X] T019 [US5] 新增 `src/agent-tools/probe.ts` 实现 `GET /api/dsh-practical-tools/agent-tools/probe` 快照与受 `DSH_PRACTICAL_TOOLS_PROBE=1` 门控的 `reset`、`stress` 动作，并接入 `src/index.ts` 与 `src/rows.ts`
- [X] T020 [US5] 新增探针测试：`tests/agent-tools-probe.test.ts` 覆盖 GET 无副作用、环境门控 403、参数非法 400、无 Agent 或并发 409、reset、stress 真实注册释放批次与响应快照；扩展 `tests/tool-change-coordinator.test.ts` 与 `tests/agent-tools.test.ts` 断言探针计数、耗时与副作用计数，并更新 `tests/status-route.test.ts`

**Checkpoint**: 真实宿主可以通过认证探针路由读取性能与功能计数，压力动作只在测试环境开放并清理临时工具。

---

## Phase 8: 实机回归与现场保留 (Priority: P1)

**Goal**: 更新实机驱动覆盖新行、探针、压力场景与既有功能，构建并运行真实 DSH 宿主测试，保留完整现场和报告。

**Independent Test**: 在 DSH `0.3.0-rc.2` 真实宿主运行后端与浏览器驱动，全部用例通过，生成 `report.md` 并保留 profile、结果、截图、日志与运行中的 GUI 进程。

- [X] T021 [US5] 更新 `.dsh/skills/real-device-test/scripts/run-test.mjs` 与 `browser-test.mjs`：校验 `agent-tools` 行、九个状态键、配置面板、探针 GET 与压力动作阈值，创建真实会话与 mock 回合，保留全部既有路由与界面用例并生成 `report.md`
- [X] T022 [US5] 更新 `.dsh/skills/real-device-test/references/cases.md`、`SKILL.md` 与 `docs/how-it-works.md`、`docs/known-risks.md`、`docs/development.md`，记录探针路由、环境门控、压力动作、实机用例与现场保留要求
- [X] T023 [US5] 运行 `pnpm format && pnpm check && pnpm build` 确认新增探针与脚本无类型、lint、测试或产物问题
- [X] T024 [US5] 搭建 `rdt-069` profile 并在真实宿主执行探针压力与全量实机驱动，修复所有失败，保留 profile、结果文件、截图、请求日志、GUI 日志、`report.md` 与运行中 GUI 进程
- [X] T025 [US5] 修复实机验证发现的问题 `I-003`、`I-004`、`I-005`、`I-006`：配置字段 volatile 投影与按差异热切换、探针临时工具输出声明、根行宿主监听绑定及伪元素悬停引用的实机用例，并补充对应单元测试 in `src/agent-tools/index.ts`, `src/agent-tools/probe.ts`, `src/tool-change-coordinator.ts`, `tests/agent-tools.test.ts`, `tests/tool-change-coordinator.test.ts`, `.dsh/skills/real-device-test/scripts/browser-test.mjs`
- [X] T026 [US5] 修复 `I-007`：完全权限会话中隐藏 `pwsh` 并在工具列表只暴露 `bash`，受限会话保留 `pwsh`，补充真实宿主请求工具列表断言 in `src/bash-instead-of-pwsh/index.ts`, `tests/bash-instead-of-pwsh.test.ts`, `.dsh/skills/real-device-test/scripts/browser-test.mjs`

**Checkpoint**: 真实宿主端到端验证通过，性能与功能计数达到阈值，既有功能无回归，现场可供复查。

---

## Dependencies & Execution Order

- **Phase 1** (`T001`) → 准备依赖与基线。
- **Phase 2 (`US2`)** (`T002` → `T003` → `T004` → `T005`) 建立协调器与三个能力集成。
- **Phase 3 (`US1`)** (`T006` → `T007` → `T008` → `T009` → `T010`) 依赖协调器模块存在，完成合并行、配置面板与旧入口移除。
- **Phase 4 (`US3`)** (`T011`) 依赖合并行与配置选项落地。
- **Phase 5 (`US4`)** (`T012`, `T013`, `T014` 可并行) 依赖最终结构确定。
- **Phase 6** (`T015` → `T016`) 在全部代码与文档完成后执行。
