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

## Technical Decisions

### Decision 1: 提示词改动范围与文本结构

- **Decision**: 仅更新 `src/job-background-wait/rule.ts` 的 `JOB_WAIT_RULE` 常量及文件注释，保持 `HOST_SECTION_NAME`、`JOB_TOOL_NAMES`、`JOB_OUTPUT_TOOL_NAME`、`REMOVED_JOB_OUTPUT_PARAMETERS`、`JOB_OUTPUT_DESCRIPTION`、`src/job-background-wait/index.ts` 与 `src/job-background-wait/shadow.ts` 不变。
- **Rationale**: 宿主 `tool:jobs` 段落注入、可见性判定、`job_output` 参数裁剪与停用回退逻辑均已稳定运行，只更新 `JOB_WAIT_RULE` 即可以最小改动满足用户确定的六条规则顺序与防卡死要求。
- **Alternatives considered**: 同步改写 `JOB_OUTPUT_DESCRIPTION` 或 `bash`/`pwsh` 工具描述；规则职责已在 `JOB_WAIT_RULE` 与工具描述间分离，重复写入工具描述会增加提示词冗余，因此不采纳。

### Decision 2: 单元测试与实机验证边界

- **Decision**: 保持 `tests/job-background-wait.test.ts` 的纯函数行为验证（替换生效、段落位置与唯一性、原生与 PTC 可见性判定、不可见会话豁免、`job_output` 裁剪与停用回退），不新增违反宪章原则 II 的提示词原文静态断言，也不触发非必要的隔离实机测试。
- **Rationale**: 本次变更仅涉及后端静态字符串常量，不改动前端 UI、DOM、宿主装载契约或前后端 HTTP 通信；`pnpm format && pnpm run full-check` 可完整覆盖类型检查、lint、源码单测、构建与产物打包校验。
- **Alternatives considered**: 在单测中逐字断言 `JOB_WAIT_RULE` 英文全文，或新增隔离实机浏览器会话；前者直接违反宪章原则 II，后者无新增装载或通信逻辑，留作按需复核。
