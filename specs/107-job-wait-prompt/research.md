# Research: 调整后台任务等待提示词

## Repository Findings

- 后台任务等待提示词位于 `src/job-background-wait/rule.ts`，通过常量 `JOB_WAIT_RULE` 导出，替换宿主 `system-prompt/assemble` 瀑布中的 `tool:jobs` 段。
- `src/job-background-wait/rule.ts` 当前包含 5 条英文规则：
  1. 慢命令后台启动并结束回合。
  2. 延迟恢复时运行后台 `sleep` 并结束回合（第 10 行：`- When you need to resume after a delay, run \`sleep\` in the background and end the turn.`）。
  3. 记录任务 id，等待会话内通知，避免轮询、前台 `sleep` 或提前取结果（第 11 行仅明确限定 `sleep in the foreground`）。
  4. 并行处理独立步骤，保持与运行中任务分工清晰。
  5. 最终回答前收集仍相关任务的结果并清理无关任务。
- `src/job-background-wait/index.ts` 通过 `replaceJobRule` 将 `tool:jobs` 段替换为 `JOB_WAIT_RULE`，按 `toolStep.declarations` 与 PTC `tools:sdk` 段中的 `job_output`、`job_list`、`job_kill` 判定注入条件，对所有可见后台任务工具的预设统一生效。
- `src/job-background-wait/shadow.ts` 负责在原生与 PTC 预设作用域内裁剪 `job_output` 的 `wait` 与 `timeout_ms` 参数、替换顶层描述为 `JOB_OUTPUT_DESCRIPTION`（`Read a background job: latest output since the previous read for stream jobs, or the result of a finished job.`），并在执行与调用展示前剥离越界等待参数。
- 后台任务等待能力归属 `agent-optimization` 功能行（`src/agent-optimization/index.ts`，选项 `jobBackgroundWait`，默认开启），功能说明位于 `docs/how-it-works.md`、`src/client/locales.ts` 与 `rows/agent-optimization/locale/`。
- 全仓库排查确认 `src/codex-behavior/prompts.ts`、`src/bash-instead-of-pwsh/` 等其他提示词模块不含后台任务、`sleep` 或轮询等待规则，本问题仅集中在 `src/job-background-wait/rule.ts`。
- `.specify/constitution.md` 原则 II 要求代码变更同步维护测试，同时禁止测试静态文案与提示词原文。当前 `tests/job-background-wait.test.ts` 第 236–249 行包含对 `JOB_WAIT_RULE` 与 `JOB_OUTPUT_DESCRIPTION` 全文的逐字断言，后续实现需按原则 II 调整为行为断言。
- `.specify/constitution.md` 原则 III 要求用户可见行为变化同步更新对应文档与元数据；机制说明唯一归属 `docs/how-it-works.md`。
- `.specify/constitution.md` 原则 IV 要求交付前通过 `pnpm format && pnpm run full-check`。

## Technical Decisions

### Decision 1: 提示词改动归属与文本定稿

- **Decision**: 仅更新 `src/job-background-wait/rule.ts` 的 `JOB_WAIT_RULE` 常量与注释，保持 `HOST_SECTION_NAME`、`JOB_TOOL_NAMES`、`JOB_OUTPUT_TOOL_NAME`、`REMOVED_JOB_OUTPUT_PARAMETERS`、`JOB_OUTPUT_DESCRIPTION`、`src/job-background-wait/index.ts` 与 `src/job-background-wait/shadow.ts` 不变。
- **Rationale**: 注入时机、可见性判定、`job_output` 影子裁剪与卸载回退均稳定运行；全仓库只有 `JOB_WAIT_RULE` 控制 `## Background jobs` 规则段，最小改动即可达成目标。
- **Alternatives considered**: 修改 `job_output` 描述或引入工具层 `sleep` 拦截；`job_output` 描述已与编排规则职责分离，工具层拦截会误伤合法固定延迟或单次等待脚本，因此不采纳。

### Decision 2: 单测对齐宪章原则 II

- **Decision**: 删除 `tests/job-background-wait.test.ts` 中对 `JOB_WAIT_RULE` 与 `JOB_OUTPUT_DESCRIPTION` 原文的逐字断言用例，保留并维持所有行为测试（`tool:jobs` 替换、段落位置与唯一性、原生与 PTC 可见性过滤、不可见会话豁免、`job_output` 参数剥离与影子同步、停用回退与幂等性）。
- **Rationale**: 宪章原则 II 明确禁止测试静态文案与提示词原文；行为测试通过导入常量断言替换、过滤、裁剪与回退逻辑，核心逻辑出错时仍会立即失败。
- **Alternatives considered**: 把逐字断言更新为新版 6 条英文全文；该做法直接违反宪章原则 II。

### Decision 3: 隔离实机测试边界

- **Decision**: 本次变更仅调整后端静态提示词字符串常量与对应纯函数单元测试，不改动前端 UI、用户交互、DOM、宿主装载或 HTTP 通信，因此不触发宪章原则 II 的强制隔离实机测试条件。
- **Rationale**: `replaceJobRule` 与 `apply` 的运行时装配路径无变更，`pnpm format && pnpm run full-check` 覆盖类型检查、lint、源码单测、构建与产物打包测试。
- **Alternatives considered**: 额外启动隔离实机抓取完整请求体；无新增装载或通信逻辑，留作按需复核项。
