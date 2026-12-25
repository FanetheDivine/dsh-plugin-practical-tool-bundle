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
