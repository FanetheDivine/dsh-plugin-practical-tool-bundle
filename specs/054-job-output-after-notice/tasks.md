---

description: "Task list for optimizing background job wait prompt and slimming job_output tool definition"
---

# Tasks: 优化后台任务等待提示词并精简 job_output 工具定义

**Input**: Design documents from `specs/054-job-output-after-notice/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `quickstart.md`

**Tests**: 按宪章原则 II 要求，同步补充并验证单元测试与真实宿主端到端测试。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行执行（不同文件、无未完成依赖）
- **[Story]**: 对应用户故事（`US1`、`US2`、`US3`）
- 每个阶段完成后对应一次独立 commit。

---

## Phase 1: User Story 2 - 更新系统提示词规则与共享常量 (Priority: P1)

**Goal**: 将 `JOB_WAIT_RULE` 更新为去重定稿的 5 条英文规则，并在 `rule.ts` 中定义 `job_output` 精简所需的共享常量，确保提示词替换行为与定稿逐字一致。

**Independent Test**: 运行 `pnpm vitest run tests/job-background-wait.test.ts`，验证 `JOB_WAIT_RULE` 5 条定稿文本完整注入且宿主原文缺席。

- [X] T001 [US2] 更新 `src/job-background-wait/rule.ts`：将 `JOB_WAIT_RULE` 替换为 FR-003 定稿 5 条英文规则，新增导出 `JOB_OUTPUT_TOOL_NAME = 'job_output'`、`REMOVED_JOB_OUTPUT_PARAMETERS = ['wait', 'timeout_ms'] as const` 与 `JOB_OUTPUT_DESCRIPTION = 'Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.'`
- [X] T002 [US2] 更新 `tests/job-background-wait.test.ts`：新增对 `JOB_WAIT_RULE` 与 `JOB_OUTPUT_DESCRIPTION` 定稿逐字内容的断言，确认提示词替换与宿主原文缺席全部通过

**Checkpoint**: `JOB_WAIT_RULE` 更新完成且现有提示词替换测试全绿；提交本阶段 commit。

---

## Phase 2: User Story 1 & User Story 3 - 精简 job_output 影子定义、运行期参数剥离与停用回退 (Priority: P1/P2) 🎯 MVP

**Goal**: 在 `job-background-wait` 行中实现覆盖原生预设与 PTC 预设的 `job_output` 作用域影子注册：移除 `wait` 与 `timeout_ms` 参数、替换描述为 `JOB_OUTPUT_DESCRIPTION`、执行期剥离 `wait`/`timeout_ms` 并保留宿主全部契约；停用行时与提示词监听一并无损回退。

**Independent Test**: 运行 `pnpm vitest run tests/job-background-wait.test.ts`，验证纯变换、原生与 PTC 双模式影子覆盖、越界传参剥离、`tools/change` 重同步、不可见不注册与停用回退。

- [ ] T003 [US1] 新增 `src/job-background-wait/shadow.ts`：实现纯函数 `stripWaitParameters`（移除 `properties` 与 `required` 中的 `wait`、`timeout_ms`）、`stripWaitArgs`（剥离入参中的 `wait`、`timeout_ms`）、`slimJobOutputDefinition`（浅克隆保留 `output`/`finalizeContent`/`presentResult`/`isConcurrencySafe` 等成员，替换 `description` 与 `parameters`，包装 `execute` 与存在时的 `presentCall` 剥离等待参数），以及 `resolveJobOutput`（优先 `tools.registered('job_output', agent)`、回退 `tools.get('job_output', agent)`）、`syncAgentJobOutput` 与 `installJobOutputShadows`（监听 `agent/created`、`agent/disposed`、`tools/change`，带防重入守卫与完整清理函数）
- [ ] T004 [US1] 更新 `src/job-background-wait/index.ts`：将 `inject` 扩展为 `['systemPrompt', 'tools', 'agents']`，在 `apply(ctx)` 中挂载 `installJobOutputShadows` 对应的 `ctx.effect` 并导出必要类型与辅助函数
- [ ] T005 [US3] 扩充 `tests/job-background-wait.test.ts`：将 `makeHost` 扩展为模拟 `tools.registered`、`tools.get`、`agents.list` 与作用域 `agent.ctx.tools.register`（支持原生与 PTC `tools.get` 返回 `undefined` 场景），验证 `inject` 断言、`stripWaitParameters` / `stripWaitArgs` / `slimJobOutputDefinition` 单测、原生与 PTC 影子覆盖、传入 `{ job_id, wait: true, timeout_ms: 5000 }` 时底层仅收到 `{ job_id }`、`finalizeContent` / `output` / `presentCall` 保留、不可见 `job_output` 不注册、`tools/change` 重同步、会话销毁释放与停用后提示词与 `job_output` 双重无损回退

**Checkpoint**: `job-background-wait` 提示词与 `job_output` 影子能力全部实现并通过单元测试；提交本阶段 commit。

---

## Phase 3: Polish & Cross-Cutting Concerns

**Purpose**: 同步归属文档、行元数据、CHANGELOG、构建产物与质量门禁，并完成实机端到端验证。

- [ ] T006 [P] 更新 `README.md`、`rows/job-background-wait/locale/zh.json`、`rows/job-background-wait/locale/en.json` 与 `cordis.patch.yml` 注释，同步描述 `job-background-wait` 精简 `job_output` 等待参数与统一等待提示词的能力
- [ ] T007 [P] 更新 `docs/how-it-works.md` 与 `docs/known-risks.md` 的「后台任务等待规范」小节，补充 `job_output` 作用域影子机制（原生与 PTC 覆盖、参数剥离、停用恢复）及对应宿主契约风险
- [ ] T008 [P] 更新 `CHANGELOG.md` 的 `Unreleased` 节，记录本次变更条目
- [ ] T009 在工作树根目录执行 `pnpm format && pnpm check` 验证构建、类型、lint、全部单测与打包测试通过，提交本阶段 commit
- [ ] T010 执行真实 DSH 宿主端到端实机验证（简洁模式、标准模式、PTC 模式及停用回退），记录实机报告至 `specs/054-job-output-after-notice/real-device-report.md` 并保留运行中的实机测试环境与访问入口供用户人工验收

---

## Dependencies & Execution Order

- **Phase 1** 无前置依赖，完成后进入 **Phase 2**。
- **Phase 2** 依赖 Phase 1 导出的常量，完成后进入 **Phase 3**。
- **Phase 3** 中 T006、T007、T008 涉及不同文档，可并行执行；随后运行 T009 完成代码门禁并提交，最后执行 T010 实机验证并保留现场。
