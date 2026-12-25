# Research: 规避后台任务卡住导致会话无限等待

## Repository Findings

- `## Background jobs` 系统提示词常量 `JOB_WAIT_RULE` 定义在 `src/job-background-wait/rule.ts`（第 7–14 行），由 `src/job-background-wait/index.ts` 的 `replaceJobRule` 在 `system-prompt/assemble` 瀑布阶段替换宿主 `tool:jobs` 段。
- 当前 `JOB_WAIT_RULE` 包含 6 条英文规则：
  1. 下一步依赖慢命令时，在后台启动并结束回合。
  2. 固定延迟时，运行一次全时长后台 `sleep` 并结束回合。
  3. 等待可通过 shell 检查的条件时，运行单个后台命令直到条件满足或到达终态再退出并结束回合；仅在检查需要非 shell 工具时采用间隔较长的后台 `sleep` 回合。
  4. 记录启动的每个后台任务 id；任务结束时在会话内收到通知，避免轮询任务本身、前台 `sleep` 或提前获取结果。
  5. 继续推进独立步骤，不重复运行中任务的工作。
  6. 给出最终回答前，在收到通知后用 `job_output` 收集仍相关的任务，并用 `job_kill` 结束不再重要的任务。
- 宿主 `bash` / `pwsh` 工具的 `run_in_background` 语义没有内置超时上限（`No timeout applies`）。若后台启动的慢命令或条件等待脚本内部没有超时、截止时间、最大重试次数或非交互输入保护，任务卡住或条件永不满足时不会退出，也不会触发会话内完成通知，导致结束回合的会话一直处于等待状态。
- `src/job-background-wait/shadow.ts` 裁剪 `job_output` 的 `wait` 与 `timeout_ms` 参数、将顶层描述替换为 `JOB_OUTPUT_DESCRIPTION`，并在执行与调用展示前剥离越界参数。
- 后台任务等待能力归属 `agent-optimization` 功能行（`src/agent-optimization/index.ts`，选项 `jobBackgroundWait`，默认开启），机制说明位于 `docs/how-it-works.md`，界面文案位于 `src/client/locales.ts` 与 `rows/agent-optimization/locale/`。
- `tests/job-background-wait.test.ts` 已按 `.specify/constitution.md` 原则 II 覆盖 `replaceJobRule`、可见性判定、`job_output` 裁剪与停用回退行为，不含对提示词原文的逐字断言。
- 全仓库排查确认 `src/codex-behavior/prompts.ts` 与 `src/bash-instead-of-pwsh/` 不包含 `## Background jobs` 规则段。
